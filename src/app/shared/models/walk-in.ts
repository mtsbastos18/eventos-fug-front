import { Participant } from './participant';

export type WalkInInviteStatus = 'valid' | 'used' | 'expired';

/** Convite de autocadastro na portaria, visto pelo operador. */
export interface WalkInInvite {
  id: number;
  token: string;
  status: WalkInInviteStatus;
  expires_at: string;
  used_at: string | null;
  participant: Participant | null;
}

/** O que a página pública mostra antes de a pessoa preencher. */
export interface PublicWalkInInfo {
  status: WalkInInviteStatus;
  event: { title: string; date: string | null; location: string | null };
}

export interface WalkInRegistration {
  name: string;
  email: string;
  phone?: string;
  document: string;
  company?: string;
  position?: string;
  city?: string;
}
