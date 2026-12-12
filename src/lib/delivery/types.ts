// Driver feed shapes (D1 `GET /delivery/me/assignments`).
// Mirrors the backend D1 driver summary — parsed fields only, no raw Json.

export interface DriverOrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  total: number;
  addressLine: string | null;
  buildingNo: string | null;
  floor: string | null;
  apartment: string | null;
  addressNotes: string | null;
  lat: number | null;
  lng: number | null;
  branchName_en: string | null;
  branchName_ar: string | null;
  customerPhone: string | null;
  customerNote: string | null;
  mapsUrl: string | null;
}

export type TicketState = "Assigned" | "Started" | "Closed";

export interface DriverTicket {
  id: string;
  orderId: string;
  staffProfileId: string;
  type: "DELIVERY";
  assignedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  note: string | null;
  /** Delivery-only: why the order failed (CUSTOMER_ABSENT, WRONG_ADDRESS, …). */
  failureReason?: string | null;
  failureNote?: string | null;
  state: TicketState;
  order: DriverOrderSummary;
}

export interface DriverFeed {
  open: DriverTicket[];
  recent: DriverTicket[];
}

export interface ProofInput {
  lat?: number;
  lng?: number;
  accuracy?: number;
}
