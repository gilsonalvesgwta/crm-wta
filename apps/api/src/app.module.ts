import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { CONFIG, type Config } from './config.js';
import { Db } from './infra/db.js';
import { mailerProvider } from './infra/mailer.js';
import { ProblemFilter } from './http/problem.js';
import { SessionGuard } from './access/session.guard.js';
import { AuthService } from './auth/auth.service.js';
import { AuthController } from './auth/auth.controller.js';
import { HealthController } from './health/health.controller.js';
import { AdminService } from './admin/admin.service.js';
import { PlatformService } from './admin/platform.service.js';
import { AdminController, PlatformController, WebhooksController } from './admin/admin.controller.js';
import { Storage } from './infra/storage.js';
import { TenantFeaturesService } from './admin/tenant-features.service.js';
import { TenantFeaturesController } from './admin/tenant-features.controller.js';
import { ActivitiesService } from './crm/activities.service.js';
import { CatalogService } from './crm/catalog.service.js';
import { ContactsService } from './crm/contacts.service.js';
import { PurchasesController, PurchasesService } from './crm/purchases.service.js';
import { DashboardService } from './crm/dashboard.service.js';
import { DealsService } from './crm/deals.service.js';
import { DispatcherService } from './crm/dispatcher.service.js';
import { FilesService } from './crm/files.service.js';
import { ImportExportService } from './crm/import-export.service.js';
import { LeadsService } from './crm/leads.service.js';
import { OrganizationsService } from './crm/organizations.service.js';
import { PipelinesService } from './crm/pipelines.service.js';
import { PrivacyService } from './crm/privacy.service.js';
import { RecordsService } from './crm/records.service.js';
import { ChannelsService } from './crm/channels.service.js';
import { MessagesService } from './crm/messages.service.js';
import { ChannelsController, EvolutionWebhookController, MessagesController } from './crm/channels.controller.js';
import { ConversationsController, QuickRepliesController } from './crm/conversations.controller.js';
import { ConversationsService } from './crm/conversations.service.js';
import { OperationService } from './crm/operation.service.js';
import { SalesService } from './crm/sales.service.js';
import { AdsService } from './crm/ads.service.js';
import { FunnelService } from './crm/funnel.service.js';
import { RealEstateService } from './crm/realestate.service.js';
import { SchoolService } from './crm/school.service.js';
import { IgFlowEngine } from './crm/ig-flows.engine.js';
import { StaleDealsService } from './crm/stale-deals.service.js';
import { TranscriptionService } from './crm/transcription.service.js';
import { CompanyAiService } from './crm/company-ai.service.js';
import { IgFlowsService } from './crm/ig-flows.service.js';
import { IgFlowsController } from './crm/ig-flows.controller.js';
import { WaFlowsController } from './crm/wa-flows.controller.js';
import { KpisService } from './crm/kpis.service.js';
import { KpisController } from './crm/kpis.controller.js';
import { ClientReportController, ClientReportPublicController } from './crm/client-report.controller.js';
import { ClientReportService } from './crm/client-report.service.js';
import { GoogleController } from './crm/google.controller.js';
import { GoogleService } from './crm/google.service.js';
import { GoogleApi } from './infra/google.js';
import { ScheduledController } from './crm/scheduled.controller.js';
import { ScheduledService } from './crm/scheduled.service.js';
import { CampaignsController, UnsubscribeController } from './crm/campaigns.controller.js';
import { VoiceController, VoiceWebhookController } from './crm/voice.controller.js';
import { VoiceService } from './crm/voice.service.js';
import { AftersaleController } from './crm/aftersale.controller.js';
import { AftersaleService } from './crm/aftersale.service.js';
import { ContactTrashService } from './crm/contact-trash.service.js';
import { ContactTrashController } from './crm/contact-trash.controller.js';
import { WhatsappNamesService } from './crm/whatsapp-names.service.js';
import { WhatsappNamesController } from './crm/whatsapp-names.controller.js';
import { CampaignsService } from './crm/campaigns.service.js';
import { QuickRepliesService } from './crm/quick-replies.service.js';
import { Evolution } from './infra/evolution.js';
import { Meta } from './infra/meta.js';
import { MetaConversionsService } from './crm/meta-conversions.service.js';
import { MetaController, MetaPlatformWebhookController, MetaConversionsController, MetaSignupController, MetaWebhookController, PlatformMetaAppController } from './crm/meta.controller.js';
import { MetaService } from './crm/meta.service.js';
import { BackupsService } from './backup/backups.service.js';
import { BackupsController, TenantBackupsController } from './backup/backups.controller.js';
import { AutomationsService } from './automations/automations.service.js';
import { AutomationsController } from './automations/automations.controller.js';
import { ApiKeysService } from './integrations/api-keys.service.js';
import { InboundService } from './integrations/inbound.service.js';
import { IntegrationsController } from './integrations/integrations.controller.js';
import { LeadFormsController, LeadFormsPublicController } from './integrations/lead-forms.controller.js';
import { LeadFormsService } from './integrations/lead-forms.service.js';
import { SalesMetricsController, SalesWebhooksController, SalesWebhooksPublicController } from './integrations/sales-webhooks.controller.js';
import { SalesMetricsService } from './integrations/sales-metrics.service.js';
import { SalesWebhooksService } from './integrations/sales-webhooks.service.js';
import { FormsController, FormsPublicController } from './forms/forms.controller.js';
import { FormsPublicService } from './forms/forms-public.service.js';
import { WebinarsController, WebinarsPublicController } from './webinars/webinars.controller.js';
import { WebinarsPublicService } from './webinars/webinars-public.service.js';
import { WebinarsService } from './webinars/webinars.service.js';
import { FormsService } from './forms/forms.service.js';
import { FormsCrmService } from './forms/forms-crm.service.js';
import { FormsCalendlyService } from './forms/forms-calendly.service.js';
import { FormsHooksService } from './forms/forms-hooks.service.js';
import { FormsResponsesService } from './forms/forms-responses.service.js';
import { FormsAgendaService } from './forms/forms-agenda.service.js';
import {
  ActivitiesController, CatalogController, ContactsController, DashboardController, DealsController, ImportsController,
  LeadsController, OrganizationsController, PipelinesController, PrivacyController, RecordsController,
} from './crm/crm.controller.js';

@Module({})
export class AppModule {
  static register(cfg: Config): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        HealthController, AuthController, AdminController, PlatformController, WebhooksController, TenantFeaturesController, ContactsController, OrganizationsController,
        CatalogController, PipelinesController, DealsController, LeadsController, ActivitiesController, RecordsController,
        ImportsController, PrivacyController, DashboardController, KpisController, ClientReportController, ClientReportPublicController, PurchasesController, IgFlowsController, WaFlowsController, ChannelsController, MessagesController, ConversationsController, QuickRepliesController, CampaignsController, UnsubscribeController, VoiceController, VoiceWebhookController, AftersaleController, ContactTrashController, WhatsappNamesController, ScheduledController, EvolutionWebhookController, MetaController, MetaWebhookController, MetaPlatformWebhookController, MetaSignupController, PlatformMetaAppController, MetaConversionsController, BackupsController, TenantBackupsController, AutomationsController, IntegrationsController, LeadFormsController, LeadFormsPublicController, SalesWebhooksController, SalesWebhooksPublicController, SalesMetricsController, FormsController, FormsPublicController, WebinarsController, WebinarsPublicController, GoogleController,
      ],
      providers: [
        { provide: CONFIG, useValue: cfg },
        Db,
        mailerProvider,
        AuthService,
        AdminService,
        PlatformService,
        Storage,
        TenantFeaturesService,
        ContactsService,
        OrganizationsService,
        CatalogService,
        PipelinesService,
        DealsService,
        LeadsService,
        ActivitiesService,
        RecordsService,
        FilesService,
        ImportExportService,
        PrivacyService,
        DashboardService,
        DispatcherService,
        Evolution, Meta, MetaService,
        MessagesService, OperationService, SalesService, AdsService, FunnelService, RealEstateService, SchoolService, ClientReportService, PurchasesService, KpisService, IgFlowEngine, IgFlowsService, StaleDealsService, TranscriptionService, CompanyAiService, ScheduledService, ConversationsService, QuickRepliesService, CampaignsService, VoiceService, AftersaleService, ContactTrashService, WhatsappNamesService,
        ChannelsService,
        BackupsService,
        AutomationsService,
        ApiKeysService,
        InboundService,
        LeadFormsService, SalesWebhooksService, SalesMetricsService,
        FormsPublicService,
        FormsService,
        FormsCalendlyService,
        FormsCrmService,
        FormsHooksService,
        FormsResponsesService,
        FormsAgendaService,
        WebinarsService, WebinarsPublicService,
        GoogleApi,
        GoogleService, MetaConversionsService,
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_FILTER, useClass: ProblemFilter },
      ],
    };
  }
}
