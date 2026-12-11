/**
 * 评测环境：App 直连上游用的是 XMLHttpRequest（React Native 里超时可靠），node 里没有——用 fetch 垫一个只够用的，
 * 这样评测走的就是供应商自己拼的请求体，不另写一份。
 */

class FetchXhr {
  status = 0;
  responseText = '';
  response: ArrayBuffer | undefined;
  responseType = '';
  timeout = 0;
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  private method = 'POST';
  private url = '';
  private headers: Record<string, string> = {};
  private resHeaders?: Headers;
  private ctl = new AbortController();

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string): void {
    this.headers[k] = v;
  }
  getResponseHeader(k: string): string | null {
    return this.resHeaders?.get(k) ?? null;
  }
  abort(): void {
    this.ctl.abort();
  }
  send(body?: string): void {
    let timedOut = false;
    const timer = this.timeout
      ? setTimeout(() => {
          timedOut = true;
          this.ctl.abort();
        }, this.timeout)
      : undefined;
    fetch(this.url, { method: this.method, headers: this.headers, body, signal: this.ctl.signal })
      .then(async (r) => {
        this.status = r.status;
        this.resHeaders = r.headers;
        if (this.responseType === 'arraybuffer') this.response = await r.arrayBuffer();
        else this.responseText = await r.text();
        this.onload?.();
      })
      .catch(() => (timedOut ? this.ontimeout?.() : this.onerror?.()))
      .finally(() => clearTimeout(timer));
  }
}

(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = FetchXhr;
