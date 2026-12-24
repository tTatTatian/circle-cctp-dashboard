import { readFileSync } from 'node:fs';
const audit = JSON.parse(readFileSync(process.argv[2] ?? 'npm-audit.json', 'utf8'));
const counts = audit.metadata?.vulnerabilities;
if (audit.error || !counts || !['critical','high','moderate','low','info','total'].every(key => Number.isSafeInteger(counts[key]) && counts[key] >= 0) || !audit.vulnerabilities || typeof audit.vulnerabilities !== 'object' || Array.isArray(audit.vulnerabilities)) {
  throw new Error('Invalid or unavailable npm runtime audit; refusing release');
}
if (counts.moderate || counts.critical || counts.high || Object.values(audit.vulnerabilities).some(v => ['moderate','critical','high'].includes(v.severity))) {
  throw new Error('Moderate, high or critical runtime advisory; refusing release');
}
console.log('Runtime audit passed:', JSON.stringify(counts));
// Print advisory package names and compatible fix hints only; never dump environment or endpoint data.
console.log('Remaining runtime advisory inventory:', JSON.stringify(Object.entries(audit.vulnerabilities).map(([name,v])=>({name,severity:v.severity,fixAvailable:v.fixAvailable}))));
