const localTime = new Intl.DateTimeFormat('ar-PS', {
  timeZone: 'Asia/Gaza',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function codeEmail(
  to: string,
  purpose: 'verify' | 'reset',
  token: string,
  expiresAt: Date,
) {
  const reset = purpose === 'reset';
  const title = reset
    ? 'رمز استعادة كلمة المرور'
    : 'رمز تأكيد البريد الإلكتروني';
  const field = reset ? 'استعادة كلمة المرور' : 'تأكيد البريد الإلكتروني';
  const instructions =
    'أدخل الرمز المكوّن من ٦ أرقام في خانة ' + field + ' في إسكان.';
  const expiry =
    'تنتهي صلاحية الرمز في ' + localTime.format(expiresAt) + ' بتوقيت غزة.';
  const note =
    'استخدم أحدث رمز مرة واحدة فقط. لا تشاركه مع أحد. إذا لم تطلبه، تجاهل الرسالة.';
  return {
    to,
    subject: 'ISKAN | ' + title,
    text: [title, instructions, token, expiry, note].join('\n\n'),
    html: [
      '<div dir="rtl" lang="ar" style="font:16px/1.7 Arial,sans-serif;padding:16px">',
      '<strong>ISKAN</strong>',
      '<h2>' + title + '</h2>',
      '<p>' + instructions + '</p>',
      '<code dir="ltr" style="display:block;text-align:center;letter-spacing:4px;user-select:all;padding:14px;border:2px solid #146b58;border-radius:10px;font:bold 28px/1.6 monospace">',
      token,
      '</code>',
      '<p>' + expiry + '</p>',
      '<p>' + note + '</p></div>',
    ].join(''),
  };
}
