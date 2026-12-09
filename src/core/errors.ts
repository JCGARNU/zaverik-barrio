export type DomainErrorCode =
  | "not_found" | "invalid_input" | "no_coverage" | "slot_unavailable" | "slot_full"
  | "price_changed" | "not_allowed" | "too_late";

export class DomainError extends Error {
  constructor(public code: DomainErrorCode, message: string, public data: Record<string, unknown> = {}) {
    super(message);
    this.name = "DomainError";
  }
}
