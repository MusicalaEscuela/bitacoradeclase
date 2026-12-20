const requiredComponents = ["componenteTecnico", "componenteTeorico", "componenteObras"];
export const requiredComponentMessage = "Agrega al menos una actividad en el componente técnico, teórico o de repertorio (obras) para guardar la bitácora.";

export function hasRequiredComponent(content, overrides = {}) {
  const normalized = String(content || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const sections = [...normalized.matchAll(/(?:^|\n)(DOCENTE|TAREAS \/ OBSERVACIONES|COMPONENTE CORPORAL|COMPONENTE TECNICO|COMPONENTE TEORICO|COMPONENTE DE OBRAS):/g)];
  if (sections.some((section, index) => {
    if (!["COMPONENTE TECNICO", "COMPONENTE TEORICO", "COMPONENTE DE OBRAS"].includes(section[1])) return false;
    const value = normalized.slice(section.index + section[0].length, sections[index + 1]?.index ?? normalized.length).trim();
    return Boolean(value);
  })) return true;
  return Object.values(overrides || {}).some(item => item?.enabled &&
    requiredComponents.some(key => Array.isArray(item[key]) && item[key].some(value => String(value || "").trim())));
}
