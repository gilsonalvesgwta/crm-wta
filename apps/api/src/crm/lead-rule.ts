/**
 * Quando um contato conta como lead nos painéis: chegou por anúncio (clique no
 * anúncio de WhatsApp ou link com UTM), por formulário, virou lead ou ganhou um
 * negócio. Conversa comum de WhatsApp ou Instagram (suporte, pais de alunos,
 * fornecedores, administrativo) não conta até alguém criar um negócio para ela.
 */
export function isLeadContact(c: string): string {
  return `(exists (select 1 from deals ld where ld.contact_id = ${c}.id)
    or exists (select 1 from leads ll where ll.contact_id = ${c}.id)
    or exists (select 1 from whatsapp_ad_clicks lw where lw.contact_id = ${c}.id)
    or exists (select 1 from lead_form_responses lr where lr.contact_id = ${c}.id)
    or exists (select 1 from attribution_touches lt where lt.contact_id = ${c}.id and lt.recorded_via <> 'channel'))`;
}
