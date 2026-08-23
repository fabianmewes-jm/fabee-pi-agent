import {
	type Attributes,
	type Context,
	context,
	propagation,
	ROOT_CONTEXT,
	type Span,
	type SpanOptions,
	SpanStatusCode,
	trace,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

const DEFAULT_OTLP_ENDPOINT = "http://alloy-telemetry.observability.svc.cluster.local:4318";
const tracer = trace.getTracer("fabee-pi-agent");
let sdk: NodeSDK | undefined;

export interface TelemetryCarrier {
	traceparent?: string;
	tracestate?: string;
	baggage?: string;
}

export function initializeTelemetry(): NodeSDK | undefined {
	if (process.env.OTEL_SDK_DISABLED?.toLowerCase() === "true") return undefined;
	if (sdk) return sdk;

	const baseEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || DEFAULT_OTLP_ENDPOINT;
	const traceEndpoint =
		process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || `${baseEndpoint.replace(/\/$/, "")}/v1/traces`;
	const serviceName = process.env.OTEL_SERVICE_NAME || "fabee-pi-agent";
	const deploymentEnvironment = process.env.OTEL_DEPLOYMENT_ENVIRONMENT || "bici";

	sdk = new NodeSDK({
		resource: resourceFromAttributes({
			[ATTR_SERVICE_NAME]: serviceName,
			"deployment.environment": deploymentEnvironment,
		}),
		traceExporter: new OTLPTraceExporter({ url: traceEndpoint }),
	});
	sdk.start();
	return sdk;
}

export async function shutdownTelemetry(): Promise<void> {
	const activeSdk = sdk;
	sdk = undefined;
	await activeSdk?.shutdown();
}

export function extractTelemetryContext(carrier: TelemetryCarrier | undefined): Context {
	if (!carrier) return ROOT_CONTEXT;
	return propagation.extract(ROOT_CONTEXT, carrier);
}

export function activeTraceFields(): { trace_id?: string; span_id?: string } {
	const spanContext = trace.getSpan(context.active())?.spanContext();
	if (!spanContext || !trace.isSpanContextValid(spanContext)) return {};
	return { trace_id: spanContext.traceId, span_id: spanContext.spanId };
}

export function startSpan(
	name: string,
	attributes: Attributes,
	parentContext: Context = context.active(),
	options: SpanOptions = {},
): Span {
	return tracer.startSpan(name, { ...options, attributes }, parentContext);
}

export async function withSpan<T>(
	name: string,
	attributes: Attributes,
	fn: (span: Span) => Promise<T>,
	parentContext: Context = context.active(),
	options: SpanOptions = {},
): Promise<T> {
	const span = startSpan(name, attributes, parentContext, options);
	try {
		return await context.with(trace.setSpan(parentContext, span), () => fn(span));
	} catch (error) {
		recordSpanError(span, error);
		throw error;
	} finally {
		span.end();
	}
}

export function recordSpanError(span: Span, error: unknown): void {
	const message = error instanceof Error ? error.message : String(error);
	span.recordException(error instanceof Error ? error : new Error(message));
	span.setStatus({ code: SpanStatusCode.ERROR, message });
}
