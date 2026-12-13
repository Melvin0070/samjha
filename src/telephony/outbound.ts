// The request that asks Plivo to ring a phone. Pure: it builds the request and
// never sends it. A number is personal data: it appears in the request body
// and nowhere else, and anything written down gets the masked form.

const INDIA_MOBILE = /^\+91[6-9]\d{9}$/;
const INDIA_NUMBER = /^\+91\d{10}$/;
const API = "https://api.plivo.com/v1/Account";
const SHOWN_DIGITS = 2;
/** Long enough for the six terms said slowly with a second explanation each; a stuck call still ends. */
const CALL_LIMIT_SEC = 900;
const RING_SEC = 30;

export interface OutboundCall {
  authId: string;
  authToken: string;
  /** The team's Indian number. */
  from: string;
  to: string;
  answerUrl: string;
  hangupUrl: string;
}

export interface PlivoRequest {
  url: string;
  init: { method: "POST"; headers: Record<string, string>; body: string };
}

const BARE_MOBILE_DIGITS = 10;

/** A number as people write it in an env file, as E.164. Ten bare digits are taken as Indian. */
export function e164(number: string): string {
  const digits = number.replace(/\D/g, "");
  if (digits === "") {
    return "";
  }
  return `+${digits.length === BARE_MOBILE_DIGITS ? `91${digits}` : digits}`;
}

/** `+91XXXXXXXX12`: enough to tell two calls apart, not enough to ring anyone. */
export function maskNumber(number: string): string {
  const digits = number.replace(/\D/g, "");
  return digits.length <= SHOWN_DIGITS ? "X".repeat(digits.length) : `${"X".repeat(digits.length - SHOWN_DIGITS)}${digits.slice(-SHOWN_DIGITS)}`;
}

/** R-TEL-20: only an Indian mobile is rung, and only from an Indian number. Returns why not, or null. */
export function outboundProblem(call: Pick<OutboundCall, "from" | "to">): string | null {
  if (!INDIA_MOBILE.test(call.to)) {
    return "the number to ring must be an Indian mobile, written +91 and ten digits";
  }
  if (!INDIA_NUMBER.test(call.from)) {
    return "the number to ring from must be an Indian number, written +91 and ten digits";
  }
  return null;
}

export function callRequest(call: OutboundCall): PlivoRequest {
  const problem = outboundProblem(call);
  if (problem) {
    throw new Error(problem);
  }
  const strip = (number: string): string => number.replace("+", "");
  return {
    url: `${API}/${encodeURIComponent(call.authId)}/Call/`,
    init: {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${call.authId}:${call.authToken}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: strip(call.from),
        to: strip(call.to),
        answer_url: call.answerUrl,
        answer_method: "POST",
        hangup_url: call.hangupUrl,
        hangup_method: "POST",
        ring_timeout: RING_SEC,
        time_limit: CALL_LIMIT_SEC,
      }),
    },
  };
}
