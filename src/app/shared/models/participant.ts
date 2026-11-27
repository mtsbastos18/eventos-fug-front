export interface Participant {
  id?: number;
  event_id: number;
  name: string;
  email: string;
  document: string;
  phone: string;
  company?: string;
  position?: string;
  city?: string;
  additional_info?: string;
  created_at?: string;
  checked_in_at?: string | null;
  checkin_token?: string;
  ticket_id?: number | null;
  /** Preenchido quando o participante foi cadastrado na portaria, sem ingresso. */
  registered_by_user_id?: number | null;
}
