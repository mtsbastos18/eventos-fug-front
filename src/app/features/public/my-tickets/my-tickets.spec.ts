import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { provideToastr } from 'ngx-toastr';
import { provideAnimations } from '@angular/platform-browser/animations';

import { MyTicketsComponent } from './my-tickets';
import { CustomerAuthService } from '../../../core/services/customer-auth';

describe('MyTicketsComponent', () => {
  let component: MyTicketsComponent;
  let fixture: ComponentFixture<MyTicketsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideToastr(),
        provideAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { parent: { snapshot: { paramMap: new Map([['tenantSlug', 'cliente-x']]) } } },
        },
      ],
      imports: [MyTicketsComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(MyTicketsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sai da tela protegida depois do logout', () => {
    const router = TestBed.inject(Router);
    const auth = TestBed.inject(CustomerAuthService);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(auth, 'logout').mockImplementation(() => {});

    component.logout();

    expect(auth.logout).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/e', 'cliente-x']);
  });
});
