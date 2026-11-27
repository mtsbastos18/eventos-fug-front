import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { of, switchMap } from 'rxjs';
import { TenantAdminService } from '../../../core/services/tenant-admin';
import { Tenant, TenantUserSummary } from '../../../shared/models/tenant';
import { BrandPalette, brandPalette } from '../../../core/utils/brand-colors';

type BrandAsset = 'logo' | 'favicon';

@Component({
  selector: 'app-tenant-form-modal',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './tenant-form-modal.html',
  styleUrl: './tenant-form-modal.css',
})
export class TenantFormModalComponent implements OnChanges, OnDestroy {
  private tenantAdminService = inject(TenantAdminService);
  private fb = inject(FormBuilder);
  private toastr = inject(ToastrService);

  @Input() show = false;
  @Input() tenantToEdit: Tenant | null = null;
  @Output() saved = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  isSubmitting = false;
  /** Arquivos selecionados e ainda não salvos. */
  files: Record<BrandAsset, File | null> = { logo: null, favicon: null };
  /** URLs temporárias (object URLs) dos arquivos selecionados, para o preview. */
  previews: Record<BrandAsset, string | null> = { logo: null, favicon: null };

  users: TenantUserSummary[] = [];
  loadingUsers = false;

  inviteForm: FormGroup = this.fb.group({
    name: [''],
    email: ['', [Validators.email]],
    role: ['staff', Validators.required],
  });

  tenantForm: FormGroup = this.fb.group({
    name: ['', Validators.required],
    slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    legal_name: [''],
    mail_from_name: [''],
    mail_reply_to: ['', Validators.email],
    certificate_prefix: [''],
    site_url: [''],
    status: ['active', Validators.required],
    // Vazio na criação = padrão da plataforma, definido no backend.
    platform_fee_percent: [null as number | null, [Validators.min(0), Validators.max(99.99)]],
    primary_color: ['#820639'],
    secondary_color: ['#f0b429'],
    accent_color: ['#a94f84'],
    surface_color: ['#f6eef3'],
  });

  get isEditing(): boolean {
    return !!this.tenantToEdit;
  }

  get preview() {
    return this.tenantForm.value;
  }

  /** As mesmas variações que o tema aplica na interface, para o preview ser fiel. */
  get previewPalette(): BrandPalette {
    return brandPalette(this.preview.primary_color ?? '', this.preview.secondary_color);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['show'] && this.show) {
      this.resetForm();
      this.loadUsers();
    }
  }

  onNameInput(): void {
    if (this.isEditing) return;

    const name: string = this.tenantForm.value.name ?? '';
    const slug = name
      .normalize('NFD')
      .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-');

    this.tenantForm.patchValue({ slug }, { emitEvent: false });
  }

  onAssetSelected(event: Event, asset: BrandAsset): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.files[asset] = file;
    this.setPreview(asset, file ? URL.createObjectURL(file) : null);
  }

  clearAsset(input: HTMLInputElement, asset: BrandAsset): void {
    input.value = '';
    this.files[asset] = null;
    this.setPreview(asset, null);
  }

  ngOnDestroy(): void {
    this.setPreview('logo', null);
    this.setPreview('favicon', null);
  }

  /** Troca a URL temporária do arquivo selecionado, liberando a anterior da memória. */
  private setPreview(asset: BrandAsset, url: string | null): void {
    const current = this.previews[asset];
    if (current) URL.revokeObjectURL(current);
    this.previews[asset] = url;
  }

  close(): void {
    this.closed.emit();
  }

  onSubmit(): void {
    if (this.tenantForm.invalid) return;

    this.isSubmitting = true;
    const payload = { ...this.tenantForm.value };
    // Campo em branco não vai no payload: na criação o backend aplica a comissão
    // padrão; na edição mantém a atual.
    if (payload.platform_fee_percent === null || payload.platform_fee_percent === '') {
      delete payload.platform_fee_percent;
    }

    const request = this.isEditing
      ? this.tenantAdminService.updateTenant(this.tenantToEdit!.id, payload)
      : this.tenantAdminService.createTenant(payload);

    // Espera os uploads (logo e favicon) terminarem antes de emitir `saved`, para que a lista
    // recarregada (e o preview da imagem atual ao reabrir o modal) já venha com os arquivos novos.
    const { logo, favicon } = this.files;
    request
      .pipe(
        switchMap((tenant) =>
          logo ? this.tenantAdminService.uploadLogo(tenant.id, logo) : of(tenant),
        ),
        switchMap((tenant) =>
          favicon ? this.tenantAdminService.uploadFavicon(tenant.id, favicon) : of(tenant),
        ),
      )
      .subscribe({
        next: () => {
          this.isSubmitting = false;
          this.toastr.success(
            this.isEditing ? 'Cliente atualizado com sucesso!' : 'Cliente criado com sucesso!',
            'Sucesso',
          );
          this.saved.emit();
        },
        error: () => {
          this.isSubmitting = false;
          this.toastr.error(
            this.isEditing ? 'Erro ao atualizar cliente.' : 'Erro ao criar cliente.',
            'Erro',
          );
        },
      });
  }

  private resetForm(): void {
    this.files = { logo: null, favicon: null };
    this.setPreview('logo', null);
    this.setPreview('favicon', null);

    if (this.tenantToEdit) {
      this.tenantForm.reset({
        name: this.tenantToEdit.name,
        slug: this.tenantToEdit.slug,
        legal_name: this.tenantToEdit.legal_name ?? '',
        mail_from_name: this.tenantToEdit.mail_from_name ?? '',
        mail_reply_to: this.tenantToEdit.mail_reply_to ?? '',
        certificate_prefix: this.tenantToEdit.certificate_prefix ?? '',
        site_url: this.tenantToEdit.site_url ?? '',
        status: this.tenantToEdit.status,
        platform_fee_percent: Number(this.tenantToEdit.platform_fee_percent ?? 0),
        primary_color: this.tenantToEdit.primary_color,
        secondary_color: this.tenantToEdit.secondary_color,
        accent_color: this.tenantToEdit.accent_color,
        surface_color: this.tenantToEdit.surface_color,
      });
    } else {
      this.tenantForm.reset({
        status: 'active',
        platform_fee_percent: null,
        primary_color: '#7a3468',
        secondary_color: '#f0b429',
        accent_color: '#a94f84',
        surface_color: '#f6eef3',
      });
    }
  }

  private loadUsers(): void {
    this.users = [];
    if (!this.isEditing) return;

    this.loadingUsers = true;
    this.tenantAdminService.getTenantUsers(this.tenantToEdit!.id).subscribe({
      next: (users) => {
        this.users = users;
        this.loadingUsers = false;
      },
      error: () => {
        this.loadingUsers = false;
      },
    });
  }

  invite(): void {
    if (this.inviteForm.invalid || !this.tenantToEdit) return;

    const { name, email, role } = this.inviteForm.value;

    this.tenantAdminService
      .inviteTenantUser(this.tenantToEdit.id, {
        name,
        email,
        role: role as 'owner' | 'staff' | 'viewer',
      })
      .subscribe({
        next: (user) => {
          this.users = [...this.users, user];
          this.inviteForm.reset({ role: 'staff' });
          this.toastr.success(
            user.invited
              ? 'Convite enviado por e-mail — o usuário vai definir a própria senha.'
              : 'Usuário vinculado ao cliente.',
            'Sucesso',
          );
        },
        error: (err) => {
          this.toastr.error(err.error?.message || 'Erro ao convidar usuário.', 'Erro');
        },
      });
  }

  removeUser(userId: number): void {
    if (!this.tenantToEdit) return;

    this.tenantAdminService.removeTenantUser(this.tenantToEdit.id, userId).subscribe({
      next: () => {
        this.users = this.users.filter((u) => u.id !== userId);
      },
      error: () => {
        this.toastr.error('Erro ao remover usuário.', 'Erro');
      },
    });
  }
}
