import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideToastr } from 'ngx-toastr';
import { provideAnimations } from '@angular/platform-browser/animations';

import { CheckinComponent } from './checkin';

describe('CheckinComponent — leitor USB', () => {
  let fixture: ComponentFixture<CheckinComponent>;
  let component: CheckinComponent;
  let http: HttpTestingController;

  beforeEach(async () => {
    localStorage.setItem('checkin-input-mode', 'scanner');
    localStorage.setItem('checkin-auto-print', '0');

    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideToastr(),
        provideAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '7' }) } } },
      ],
      imports: [CheckinComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CheckinComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne((r) => r.url.endsWith('/admin/events/7')).flush({ id: 7, title: 'Evento' });
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  function scan(text: string): void {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#scanner-input');
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }

  it('lembra o modo leitor e não monta a câmera', () => {
    expect(component.inputMode).toBe('scanner');
    expect(fixture.nativeElement.querySelector('zxing-scanner')).toBeNull();
    expect(fixture.nativeElement.querySelector('#scanner-input')).not.toBeNull();
  });

  it('envia o texto lido no Enter e limpa o campo', () => {
    scan('URNÇUUIDÇ0F8FAD5B-D9CB-469F-A165-70867728950E');

    const req = http.expectOne((r) => r.url.endsWith('/admin/events/7/checkin'));
    expect(req.request.body).toEqual({ token: 'URNÇUUIDÇ0F8FAD5B-D9CB-469F-A165-70867728950E' });
    req.flush({ message: 'ok', participant: { name: 'Ana' } });

    expect(fixture.nativeElement.querySelector('#scanner-input').value).toBe('');
    expect(component.lastCheckin?.success).toBe(true);
  });

  it('ignora Enter vazio', () => {
    scan('   ');
    http.expectNone((r) => r.url.endsWith('/checkin'));
  });

  it('volta para a câmera ao trocar o modo', () => {
    component.onInputModeChange('camera');
    fixture.detectChanges();

    expect(localStorage.getItem('checkin-input-mode')).toBe('camera');
    expect(fixture.nativeElement.querySelector('#scanner-input')).toBeNull();
  });
});
