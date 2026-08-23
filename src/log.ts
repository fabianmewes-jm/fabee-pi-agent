import { activeTraceFields } from "./tracing.js";

export interface RunLogContext {
	runId: string;
	sessionId: string;
	turnId?: string;
}

type LogLevel = "info" | "warn" | "error";

function writeLog(level: LogLevel, ctx: RunLogContext | "system", message: string, details?: string): void {
	const entry: Record<string, unknown> = {
		timestamp: new Date().toISOString(),
		level,
		service_name: process.env.OTEL_SERVICE_NAME || "fabee-pi-agent",
		...activeTraceFields(),
	};
	if (ctx !== "system") {
		entry.run_id = ctx.runId;
		entry.session_id = ctx.sessionId;
		if (ctx.turnId) entry.turn_id = ctx.turnId;
	}
	entry.message = message;
	if (details && process.env.FABEE_LOG_INCLUDE_DETAILS?.toLowerCase() === "true") {
		entry.details = details;
	}
	console.error(JSON.stringify(entry));
}

export function logInfo(ctx: RunLogContext | "system", message: string): void {
	writeLog("info", ctx, message);
}

export function logWarning(ctx: RunLogContext | "system", message: string, details?: string): void {
	writeLog("warn", ctx, message, details);
}

export function logError(ctx: RunLogContext | "system", message: string, details?: string): void {
	writeLog("error", ctx, message, details);
}
