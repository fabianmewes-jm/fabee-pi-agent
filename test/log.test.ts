import { afterEach, describe, expect, it, vi } from "vitest";
import * as log from "../src/log.js";

afterEach(() => {
	vi.restoreAllMocks();
	delete process.env.FABEE_LOG_INCLUDE_DETAILS;
});

describe("structured logging", () => {
	it("writes correlation fields as JSON without sensitive details by default", () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

		log.logError(
			{ runId: "run-1", sessionId: "session-1", turnId: "turn-1" },
			"Tool execution failed",
			"sensitive tool output",
		);

		expect(error).toHaveBeenCalledOnce();
		expect(JSON.parse(String(error.mock.calls[0]?.[0]))).toMatchObject({
			level: "error",
			service_name: "fabee-pi-agent",
			run_id: "run-1",
			session_id: "session-1",
			turn_id: "turn-1",
			message: "Tool execution failed",
		});
		expect(String(error.mock.calls[0]?.[0])).not.toContain("sensitive tool output");
	});
});
