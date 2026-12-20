import { activityResource, isResourceComponent, putActivityResource } from "./activity-resources.js";
import { normalizeText } from "./shared.js";

export function isUltimateRealisticRock(value) {
  return /\b(?:ultima(?:te)?|ultimo) realistic rock\b/.test(normalizeText(value).replace(/[^a-z0-9]+/g, " "));
}

export function findAutomaticResource(rules, component, activity) {
  const key = normalizeText(activity);
  const matching = rules?.find(rule => rule.component === component && normalizeText(rule.activity) === key);
  return matching || (isUltimateRealisticRock(activity) && isResourceComponent(component)
    ? rules?.find(rule => rule.resourceId === "cr-717875069496" && isUltimateRealisticRock(rule.activity))
    : undefined);
}

export function setAutomaticResource(rules, component, activity, resource, note) {
  const key = normalizeText(activity);
  const remaining = (rules || []).filter(rule =>
    rule.component !== component || normalizeText(rule.activity) !== key
  );
  if (!key || !isResourceComponent(component) || !resource) return remaining;

  const [rule] = putActivityResource([], component, activity, resource, note);
  if (!rule.resourceId || !rule.links.length) return remaining;
  return [...remaining, rule];
}

export function normalizeAutomaticResources(value) {
  if (!Array.isArray(value)) return [];
  return value.reduce((rules, rule) => {
    if (!rule || typeof rule.activity !== "string") return rules;
    return setAutomaticResource(rules, rule.component, rule.activity, rule, rule.note);
  }, []);
}

export function addAutomaticResources(links, rules, component, addedActivities) {
  return addedActivities.reduce((next, activity) => {
    if (activityResource(next, component, activity)) return next;
    const rule = findAutomaticResource(rules, component, activity);
    return rule ? putActivityResource(next, component, activity, rule, rule.note) : next;
  }, links);
}
