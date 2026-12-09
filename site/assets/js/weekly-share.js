(() => {
  "use strict";
  const button = document.querySelector("#weekly-image");
  const main = button?.closest("main");
  if (!main) return;
  const status = main.querySelector("#weekly-share-status");
  button.addEventListener("click", async () => {
    const lines = [
      ["피파고수 위클리", "#155c37", 38],
      [main.querySelector("header p").textContent, "#283e34", 24],
      [main.querySelector("#weekly-sample").textContent, "#283e34", 22]
    ];
    for (const section of main.querySelectorAll("[data-image-section]")) {
      lines.push([section.querySelector("h2").textContent, "#155c37", 27]);
      const items = Array.from(section.querySelectorAll("li"));
      const entries = items.length ? items.slice(0, 5) : Array.from(section.querySelectorAll("p"));
      for (const entry of entries) {
        const sign = entry.querySelector(".fg-value-up,.fg-value-down");
        const color = sign?.classList.contains("fg-value-up") ? "#bf2732" : sign ? "#155bb8" : "#21372c";
        lines.push([entry.textContent.trim().replace(/\s+/g," "), color, 22]);
      }
    }
    lines.push([location.host + location.pathname, "#53675c", 19]);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 80 + lines.reduce((height, line) => height + line[2] + 15, 0);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#f7fbf8";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle = "#155c37";
      ctx.fillRect(0,0,canvas.width,12);
      let y = 50;
      for (const [line,color,size] of lines) {
        ctx.font = (size >= 27 ? "bold " : "") + size + 'px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
        ctx.textBaseline = "top";
        ctx.fillStyle = color;
        ctx.fillText(line,42,y,816);
        y += size + 15;
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
      if (!blob) throw Error("PNG");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "fifagosu-weekly-" + location.pathname.split("/")[2] + ".png";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url),30000);
      status.textContent = "요약 이미지를 저장했습니다.";
    } catch {
      status.textContent = "이미지를 저장하지 못했습니다. 다시 시도해 주세요.";
    }
  });
  main.querySelector("#weekly-share").addEventListener("click", async () => {
    const url = document.querySelector('link[rel="canonical"]').href;
    try {
      if (navigator.share) await navigator.share({title:document.title,url});
      else { await navigator.clipboard.writeText(url); status.textContent = "공유 링크를 복사했습니다."; }
    } catch (e) {
      if (e.name !== "AbortError") status.textContent = url;
    }
  });
})();
