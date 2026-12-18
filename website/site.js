'use strict';
const button = document.querySelector('#copy');
const checksum = document.querySelector('#sha');
const status = document.querySelector('#copy-status');
if (button && checksum && status) {
  button.addEventListener('click', async () => {
    const value = checksum.textContent.trim();
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      status.textContent = 'Đã sao chép mã SHA-256.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(checksum);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Đã chọn mã SHA-256. Nhấn Ctrl+C để sao chép.';
    }
  });
}
