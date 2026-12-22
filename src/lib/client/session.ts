export async function workspaceFetch(input: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  const uid = sessionStorage.getItem("echoai.uid");
  if (uid) headers.set("x-echoai-user", uid);
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) location.replace("/login?next=" + encodeURIComponent("/" + location.search));
  return res;
}

export function leaveWorkspace() {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith("echoai:") || key.startsWith("echoai.")) sessionStorage.removeItem(key);
  }
  new BroadcastChannel("echo-auth").postMessage("logout");
  location.replace("/login");
}
