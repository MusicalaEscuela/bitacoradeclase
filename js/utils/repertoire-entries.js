export function readRepertoireEntries(student = {}) {
  const asList = value => Array.isArray(value) ? value.filter(Boolean) : value ? [value] : [];
  const entries = [student.repertorioProceso, student.repertoireProgress, student.repertorioEscogido, student.repertoire].flatMap(asList);
  return entries.length ? entries : [student.repertorio, student.proyectoFinal].flatMap(asList);
}
