const stageLabels: Record<string, string> = {
  "Master aprovado": "Master approved",
  "Arquivo master ausente": "Master file missing",
  "Master para revisão": "Master in review",
  "Aprovação do roteiro": "Script approval",
  "Checagem de fontes": "Source check",
  "Preparação dos assets": "Asset preparation",
  "Rough cut": "Rough cut",
  "TTS pendente": "Narration pending",
  "Sincronização": "Synchronization",
  "Master pendente": "Master pending",
  "Produção": "Production",
  "Manifesto inválido": "Invalid manifest",
  "Roteiro pendente": "Script pending",
  "Extrair narração": "Extract narration",
  "Revisar assets e créditos": "Review assets and credits",
  "Revisar fontes e licenças": "Review sources and licenses",
  "Montar planos": "Build plan",
  "Gerar thumbnail": "Generate thumbnail",
  "Renderizar rough cut": "Render rough cut",
  "Renderizar master": "Render master",
  "Pronto": "Ready",
};

/** Backends and old workspaces still emit Portuguese stage labels. */
export function displayStage(stage: string | undefined | null) {
  if (!stage) return "";
  return stageLabels[stage] ?? stage;
}

export function displayPhase(phase: string | undefined | null) {
  if (!phase) return "";
  const phaseLabels: Record<string, string> = {
    "master-renderizado": "master-rendered",
    "master-aprovado": "master-approved",
    "preparando-assets": "preparing-assets",
    "pesquisa-de-fontes": "source-research",
    "roteiro-em-revisao": "script-in-review",
    "roteiro-recebido": "script-received",
  };
  return phaseLabels[phase] ?? phase.replace(/-/g, " ");
}
