export type ParticipantImportStatus = 'valid' | 'duplicate' | 'error';

export interface ParticipantImportRow {
  /** Número da linha na planilha (o cabeçalho é a linha 1). */
  row: number;
  data: {
    name: string | null;
    email: string | null;
    document: string | null;
    phone: string | null;
    company: string | null;
    position: string | null;
    city: string | null;
    additional_info: string | null;
  };
  status: ParticipantImportStatus;
  errors: string[];
}

export interface ParticipantImportReport {
  rows: ParticipantImportRow[];
  summary: {
    total: number;
    valid: number;
    duplicate: number;
    error: number;
    /** null quando o evento não tem teto de capacidade. */
    remaining_capacity: number | null;
  };
  /** Só na confirmação. */
  imported?: number;
  message?: string;
}
