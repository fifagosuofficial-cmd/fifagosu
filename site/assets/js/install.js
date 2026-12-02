/* Register the native install event before loading the rest of the page. */
(()=>{
 let promptEvent=null,installed=false,busy=false;
 const ua=navigator.userAgent||"",ios=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1),android=/Android/i.test(ua),edge=/Edg\//i.test(ua),safari=/Safari/i.test(ua)&&!/Chrome|Chromium|Edg|OPR|CriOS/i.test(ua),inApp=/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|; wv\)/i.test(ua);
 const mode=matchMedia("(display-mode: standalone)");
 let buttons=[];
 const refresh=()=>buttons.forEach(b=>{b.hidden=installed||mode.matches||navigator.standalone===true;b.disabled=busy});
 window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();promptEvent=e;installed=false;refresh()});
 window.addEventListener("appinstalled",()=>{promptEvent=null;installed=true;refresh()});
 mode.addEventListener?.("change",refresh);
 const help=()=>{const message=ios?"공유 버튼 → 홈 화면에 추가 → 추가를 눌러 주세요. 앱 내 브라우저라면 Safari에서 먼저 열어 주세요.":inApp?"앱 내 브라우저에서는 설치가 제한될 수 있습니다. Chrome 또는 Safari에서 fifagosu.com을 열어 주세요.":android?"브라우저에서 자동 설치 요청을 제공하지 않았습니다. Chrome 메뉴 ⋮ → 앱 설치 또는 홈 화면에 추가를 눌러 주세요.":edge?"Edge 메뉴 … → 앱 → 이 사이트를 앱으로 설치를 눌러 주세요. 설치 후 바탕화면 바로가기와 작업표시줄 고정을 선택할 수 있습니다.":safari?"Mac Safari에서 파일 → Dock에 추가를 선택하세요.":/Chrome|Chromium/i.test(ua)?"Chrome 주소창의 설치 아이콘 또는 메뉴 ⋮ → 전송, 저장 및 공유 → 페이지를 앱으로 설치를 선택하세요.":"Chrome 또는 Microsoft Edge에서 fifagosu.com을 열어 주세요.";
 document.getElementById("fgInstallHelp").textContent=message;const dialog=document.getElementById("fgInstallDialog");if(!dialog.open)dialog.showModal()};
 const bind=()=>{buttons=[...document.querySelectorAll(".fg-install")];buttons.forEach(b=>b.addEventListener("click",async()=>{if(busy)return;if(!promptEvent){help();return}
 const p=promptEvent;promptEvent=null;busy=true;refresh();try{await p.prompt();const choice=await p.userChoice;if(choice?.outcome==="accepted")installed=true}catch{help()}finally{busy=false;refresh()}}));refresh()};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
 // Network-only worker: never cache live prices, OAuth, member pages or APIs.
 if(location.origin==="https://fifagosu.com"&&"serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(err=>console.warn("FIFAGOSU PWA registration failed",err));
})();
