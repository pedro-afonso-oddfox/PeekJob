interface NetInfo {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * A pessoa ligou a poupança de dados no telemóvel/browser, ou a rede é muito lenta (2G):
 * a app não descarrega nada antecipadamente (só o que for mesmo aberto).
 */
export function wantsLessData(nav: { connection?: NetInfo } | undefined = typeof navigator === 'undefined' ? undefined : (navigator as { connection?: NetInfo })): boolean {
  const c = nav?.connection;
  return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType ?? ''));
}
