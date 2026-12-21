export function decodeFields(value = {}) {
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, decode(entry)]));
}

function decode(value) {
  const [[kind, entry]] = Object.entries(value);
  if (kind === 'nullValue') return null;
  if (kind === 'integerValue') return Number(entry);
  if (kind === 'arrayValue') return (entry.values || []).map(decode);
  if (kind === 'mapValue') return decodeFields(entry.fields);
  return entry;
}
