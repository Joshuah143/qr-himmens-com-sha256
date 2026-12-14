export function urlText(value: string): string {
  if (!value) return ''
  if (!/^https?:\/\/[^/\\?#]/i.test(value) || /[\s\\\u0000-\u001f]/u.test(value) || !URL.canParse(value)) {
    throw new Error('Enter a complete URL starting with https:// or http://, without spaces.')
  }
  // Validate without serializing. URL.href would modify the original string.
  return value
}

function wifiEscape(value: string) {
  return value.replace(/[\\;,":]/g, '\\$&')
}

export function wifiText(ssid: string, security: string, password: string, hidden: boolean) {
  if (!ssid) {
    if (password && security !== 'nopass') throw new Error('Enter the network name.')
    return ''
  }
  if (new TextEncoder().encode(ssid).length > 32) {
    throw new Error('A network name can contain at most 32 UTF-8 bytes.')
  }
  const fields = ['WIFI:T:' + security, 'S:' + wifiEscape(ssid)]
  if (security !== 'nopass') {
    if (!password) throw new Error('Enter the password or choose No password (Open).')
    fields.push('P:' + wifiEscape(password))
  }
  if (hidden) fields.push('H:true')
  return fields.join(';') + ';;'
}

function escapeCard(value: string) {
  return value.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n')
}

// Fold at 75 octets, leaving each UTF-8 character intact.
function fold(line: string): string {
  let result = ''
  let used = 0
  const encoder = new TextEncoder()
  for (const char of line) {
    const width = encoder.encode(char).length
    if (used + width > 75) {
      result += '\r\n '
      used = 1
    }
    used += width
    result += char
  }
  return result
}

export function contactText(first: string, last: string, phone: string, email: string, org: string, website: string): string {
  const name = [first, last].filter(Boolean).join(' ')
  if (!name.trim()) {
    if (phone || email || org || website) throw new Error('Enter a first or last name.')
    return ''
  }
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('Check the email address.')
  const lines = [
    'BEGIN:VCARD', 'VERSION:3.0',
    'N:' + escapeCard(last) + ';' + escapeCard(first) + ';;;',
    'FN:' + escapeCard(name),
  ]
  if (org) lines.push('ORG:' + escapeCard(org))
  if (phone) lines.push('TEL:' + escapeCard(phone))
  if (email) lines.push('EMAIL:' + escapeCard(email))
  if (website) lines.push('URL:' + urlText(website))
  lines.push('END:VCARD')
  return lines.map(fold).join('\r\n') + '\r\n'
}
