// PDF 回退（TD-07）：通过浏览器打印对话框“另存为 PDF”，不参与自动自检
import { buildPrintHtml } from './printHtml';
import type { ProposalModel } from './model';

export interface PrintOpenResult {
  ok: boolean;
  mode: 'window' | 'iframe' | 'failed';
  message: string;
}

export function openPrintPdf(model: ProposalModel): PrintOpenResult {
  const html = buildPrintHtml(model);
  let win: Window | null = null;
  try {
    win = window.open('', '_blank', 'width=1120,height=840');
  } catch {
    win = null;
  }
  if (win) {
    try {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      return { ok: true, mode: 'window', message: '已打开打印视图：在打印对话框中选择“另存为 PDF”' };
    } catch {
      /* 落到 iframe 回退 */
    }
  }
  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', '方案书打印视图');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const cw = iframe.contentWindow;
  if (!doc || !cw) {
    iframe.remove();
    return { ok: false, mode: 'failed', message: '浏览器拦截了新窗口，请允许本站弹出窗口后重试' };
  }
  doc.open();
  doc.write(html);
  doc.close();
  window.setTimeout(() => {
    try {
      cw.focus();
      cw.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 2000);
    }
  }, 450);
  return { ok: true, mode: 'iframe', message: '已调用浏览器打印：在打印对话框选择“另存为 PDF”' };
}
