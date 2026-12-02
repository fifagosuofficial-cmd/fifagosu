/* Network-only service worker. The site requires fresh prices and authenticated requests. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET"||request.mode!=="navigate"||new URL(request.url).origin!==self.location.origin)return;
 if(new URL(request.url).pathname.startsWith("/api/"))return;
 event.respondWith(fetch(request));
});
