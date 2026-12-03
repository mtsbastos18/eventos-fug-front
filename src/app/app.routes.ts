import { Routes } from '@angular/router';
import { LandingPageComponent } from './features/public/landing-page/landing-page';
import { EventDetailsComponent } from './features/public/event-details/event-details';
import { LoginComponent } from './features/admin/login/login';
import { SetPasswordComponent } from './features/admin/set-password/set-password';
import { DashboardComponent } from './features/admin/dashboard/dashboard';
import { EventManagementComponent } from './features/admin/event-management/event-management';
import { EventArchiveComponent } from './features/admin/event-archive/event-archive';
import { ParticipantListComponent } from './features/admin/participant-list/participant-list';
import { CheckinComponent } from './features/admin/checkin/checkin';
import { LabelPrintSelectionComponent } from './features/admin/label-print-selection/label-print-selection';
import { LabelPrintPreviewComponent } from './features/admin/label-print-preview/label-print-preview';
import { CertificateTemplateEditorComponent } from './features/admin/certificate-template-editor/certificate-template-editor';
import { CertificateDispatchComponent } from './features/admin/certificate-dispatch/certificate-dispatch';
import { PublicCertificateComponent } from './features/public/public-certificate/public-certificate';
import { authGuard } from './core/guards/auth-guard';
import { masterGuard } from './core/guards/master-guard';
import { PastEventComponent } from './features/public/past-event/past-event';
import { AdminLayoutComponent } from './shared/components/admin-layout/admin-layout';
import { TenantNotFoundComponent } from './features/public/tenant-not-found/tenant-not-found';
import { TenantPickerComponent } from './features/admin/tenant-picker/tenant-picker';
import { NoTenantComponent } from './features/admin/no-tenant/no-tenant';
import { TenantManagementComponent } from './features/admin/tenant-management/tenant-management';
import { tenantResolver } from './core/resolvers/tenant.resolver';
import { CustomerAuthComponent } from './features/public/customer-auth/customer-auth';
import { TicketCheckoutComponent } from './features/public/ticket-checkout/ticket-checkout';
import { OrderStatusComponent } from './features/public/order-status/order-status';
import { MyTicketsComponent } from './features/public/my-tickets/my-tickets';
import { customerGuard } from './core/guards/customer-guard';
import { CustomerVerifyEmailComponent } from './features/public/customer-verify-email/customer-verify-email';
import { TicketManagementComponent } from './features/admin/ticket-management/ticket-management';
import { SalesManagementComponent } from './features/admin/sales-management/sales-management';
import { FinancialReportComponent } from './features/admin/financial-report/financial-report';
import { PaymentsSettingsComponent } from './features/admin/payments-settings/payments-settings';
import { WalkInRegistrationComponent } from './features/public/walk-in-registration/walk-in-registration';

export const routes: Routes = [
  {
    path: 'e/:tenantSlug',
    resolve: { tenant: tenantResolver },
    children: [
      { path: '', component: LandingPageComponent },
      { path: 'inscricao/:id', component: EventDetailsComponent },
      { path: 'eventos-passados/:id', component: PastEventComponent },
      { path: 'certificado/:token', component: PublicCertificateComponent },
      // Autocadastro na portaria: link/QR de uso único gerado pelo operador, sem login.
      { path: 'portaria/:token', component: WalkInRegistrationComponent },

      // Conta do participante (SDD-venda-ingressos §8.1). Fica sob o path do
      // cliente para herdar a identidade visual dele, mas a sessão é global:
      // o mesmo login vale em qualquer organizador (decisão D2).
      { path: 'entrar', component: CustomerAuthComponent },
      // Link antigo: o cadastro agora começa pelo mesmo passo do e-mail.
      { path: 'criar-conta', component: CustomerAuthComponent },

      // Compra. O checkout exige conta; o guard preserva a seleção de
      // ingressos para a pessoa voltar exatamente para onde estava.
      { path: 'checkout', component: TicketCheckoutComponent, canActivate: [customerGuard] },
      { path: 'pedido/:code', component: OrderStatusComponent, canActivate: [customerGuard] },
      { path: 'minha-conta/ingressos', component: MyTicketsComponent, canActivate: [customerGuard] },
    ],
  },
  // Landing institucional: carregada sob demanda, porque é grande (animações e
  // estilos próprios) e só interessa a quem chega pela raiz do site.
  {
    path: '',
    loadComponent: () =>
      import('./features/public/platform-home/platform-home').then((m) => m.PlatformHomeComponent),
  },

  // Fora do path do cliente: os e-mails de conta são da PLATAFORMA (decisão
  // D11) e não sabem de qual organizador a pessoa veio. É para cá que apontam
  // o link de `verificar-email`.
  { path: 'verificar-email', component: CustomerVerifyEmailComponent },
  { path: 'cliente-nao-encontrado', component: TenantNotFoundComponent },
  { path: 'login', component: LoginComponent },
  { path: 'definir-senha', component: SetPasswordComponent },
  {
    path: 'admin',
    canActivate: [authGuard],
    children: [
      { path: 'select-tenant', component: TenantPickerComponent },
      { path: 'sem-cliente', component: NoTenantComponent },
      {
        path: '',
        component: AdminLayoutComponent,
        children: [
          { path: 'dashboard', component: DashboardComponent },
          { path: 'events', component: EventManagementComponent },
          { path: 'events/archived', component: EventArchiveComponent },
          { path: 'events/:id/participants', component: ParticipantListComponent },
          { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
          { path: 'events/:id/checkin', component: CheckinComponent },
          { path: 'events/:id/labels', component: LabelPrintSelectionComponent },
          { path: 'events/:id/certificate', component: CertificateTemplateEditorComponent },
          { path: 'events/:id/certificates', component: CertificateDispatchComponent },
          { path: 'tenants', component: TenantManagementComponent, canActivate: [masterGuard] },

          // Venda de ingressos (SDD-venda-ingressos §8.2)
          { path: 'events/:id/tickets', component: TicketManagementComponent },
          { path: 'events/:id/orders', component: SalesManagementComponent },
          { path: 'events/:id/financial', component: FinancialReportComponent },
          { path: 'pagamentos', component: PaymentsSettingsComponent },
        ],
      },

      { path: 'events/:id/labels/print', component: LabelPrintPreviewComponent },
      // Modo totem: tela cheia, sem o layout do admin (autoatendimento no evento).
      {
        path: 'events/:id/totem',
        loadComponent: () => import('./features/admin/totem/totem').then((m) => m.TotemComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
