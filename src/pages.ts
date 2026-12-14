export const origin = 'https://qr.himmens.com'
export const pages = {
  '/': {
    title: 'Free QR Code Generator – No Signup, No Expiry | Himmens',
    description: 'Create free QR codes for links, text, Wi-Fi and contacts. Download a PNG or printable SVG. No signup, tracking, redirects or expiry. Your data stays in your browser.',
    tab: 'url',
  },
  '/wifi': {
    title: 'Free Wi-Fi QR Code Generator – Share a Network | Himmens',
    description: 'Make a Wi-Fi QR code for guests to scan and join your network. Supports hidden and open networks. Your password stays in your browser. Save as PNG or SVG.',
    tab: 'wifi',
  },
  '/vcard': {
    title: 'Free vCard QR Code Generator – Share Contact Details | Himmens',
    description: 'Create a vCard QR code for a business card or event badge. Save contact details directly in the code and download a printable SVG or PNG. No account needed.',
    tab: 'vcard',
  },
}
export type Route = keyof typeof pages
