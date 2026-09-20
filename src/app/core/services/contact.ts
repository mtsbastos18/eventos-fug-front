import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ContactMessagePayload {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message: string;
  /** Honeypot — deve ir sempre vazio. */
  website?: string;
}

@Injectable({
  providedIn: 'root',
})
export class ContactService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;

  send(payload: ContactMessagePayload): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/contact`, payload);
  }
}
