import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PublicWalkInInfo, WalkInInvite, WalkInRegistration } from '../../shared/models/walk-in';
import { TenantService } from './tenant';

/**
 * Autocadastro na portaria: o operador gera um link/QR de uso único e a
 * pessoa que chegou sem ingresso preenche os próprios dados, sem login.
 */
@Injectable({
  providedIn: 'root',
})
export class WalkInService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;
  private tenantService = inject(TenantService);

  private get publicBase(): string {
    return `${this.apiUrl}/t/${this.tenantService.currentTenant()?.slug}`;
  }

  createInvite(eventId: number): Observable<WalkInInvite> {
    return this.http.post<WalkInInvite>(`${this.apiUrl}/admin/events/${eventId}/walk-in-invites`, {});
  }

  getInvite(eventId: number, inviteId: number): Observable<WalkInInvite> {
    return this.http.get<WalkInInvite>(
      `${this.apiUrl}/admin/events/${eventId}/walk-in-invites/${inviteId}`,
    );
  }

  getPublicInvite(token: string): Observable<PublicWalkInInfo> {
    return this.http.get<PublicWalkInInfo>(`${this.publicBase}/walk-in/${token}`);
  }

  completeRegistration(token: string, data: WalkInRegistration): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.publicBase}/walk-in/${token}`, data);
  }
}
