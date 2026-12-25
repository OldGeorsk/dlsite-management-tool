(() => {
  const $ = id => document.getElementById(id);
  const dialog = $("coverManager"), content = $("coverContent"), actions = $("coverActions");
  const tr = (zh,en) => I18n.locale === "en" ? en : zh;
  let generation = 0, returnTo;
  function fail(message) {
    $("coverAlert").textContent = message;
    $("coverAlert").hidden = false;
  }
  $("closeManager").onclick = () => dialog.close();
  dialog.onclose = () => {
    generation++;
    content.replaceChildren();
    actions.replaceChildren();
    returnTo?.focus({preventScroll:true});
  };
  dialog.addEventListener("keydown", e => e.stopPropagation());

  function button(label, action, primary=false) {
    const b = document.createElement("button");
    b.className = "button "+(primary?"primary":"secondary");
    b.textContent = label;
    b.onclick = async () => {
      const current = generation;
      $("coverAlert").hidden = true;
      b.disabled = true;
      try { await action(); }
      catch {
        if (current === generation) fail(tr("操作失败，请检查图片、网络或任务状态后重试。","Check the file, network or running task and try again."));
      } finally { if (b.isConnected) b.disabled = false; }
    };
    actions.append(b);
    return b;
  }

  async function open(title, body, render, trigger) {
    const current = ++generation;
    returnTo = trigger;
    $("coverHeading").textContent = title;
    $("coverAlert").hidden = true;
    content.textContent = tr("正在读取…","Loading…");
    actions.replaceChildren();
    dialog.showModal();
    try {
      const data = await CoverImages.request(body);
      if (current === generation) render(data);
    } catch {
      if (current === generation) content.textContent = tr("无法读取，请关闭后重试。","Could not load. Close and retry.");
    }
  }

  $("chooseCover").onclick = () => {
    const rj = state.detailWork.rj;
    open(t("covers.change")+" · "+rj, {action:"options",rj}, data => {
      const labels = {auto:tr("自动匹配","Automatic"),official:tr("官网封面","Official"),
        local:tr("作品目录","Work folder"),import:tr("外部导入","Imported")};
      content.innerHTML = `<p>${tr("当前选择","Current")} · ${labels[data.mode]}</p>
        <div class="cover-options"></div><input type="file" hidden accept="image/png,image/jpeg,image/webp,image/bmp">`;
      const list = content.querySelector(".cover-options"), input = content.querySelector("input");
      let selected;
      const select = async choice => {
        if (data.mode === "import" && !confirm(tr(
          "替换后，工具保存的当前导入副本将被移除。继续吗？",
          "Replacing this cover removes the current imported copy from the library. Continue?"
        ))) return;
        await CoverImages.request({action:"select",rj,...choice});
        CoverImages.changed(rj);
        if (list.isConnected) dialog.close();
      };
      const option = (label, choice, active=false, file=null) => {
        const tile = document.createElement("button"), img = new Image(), name = document.createElement("span");
        tile.className = "cover-option";
        tile.setAttribute("aria-pressed", active);
        img.alt = "";
        img.dataset.art = rj;
        if (file) img.src = URL.createObjectURL(file);
        else img.previewRequest = {action:"preview",rj,...choice};
        img.onerror = () => {
          tile.disabled = true;
          if (selected === choice) apply.disabled = true;
          name.textContent = label+tr(" · 不可用"," · Unavailable");
        };
        name.textContent = label;
        tile.title = choice.source ? choice.source+" / "+label : label;
        tile.append(img,name);
        tile.onclick = () => {
          list.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b===tile));
          selected = choice;
          apply.disabled = false;
        };
        list.append(tile);
        return tile;
      };
      if (data.official) option(labels.official,{mode:"official"},data.mode==="official");
      for (const path of data.paths) option(path.name,{mode:"local",...path},
        path.source===data.source && path.name===data.name);
      if (!list.children.length) list.textContent = tr("未找到可选图片，可从电脑导入。","No images found. Import one from your computer.");
      input.onchange = () => {
        const file = input.files[0];
        if (!file) return;
        if (file.size > 32*1024*1024) return fail(tr("请选择不超过 32 MB 的图片。","Select an image up to 32 MB."));
        if (!list.children.length) list.replaceChildren();
        const tile = option(file.name,{mode:"import",file},false,file);
        tile.click();
        tile.scrollIntoView({block:"nearest"});
      };
      button(tr("从电脑导入","Import image"),()=>input.click());
      button(tr("恢复自动匹配","Use automatic"),()=>select({mode:"auto"}));
      const apply = button(tr("应用封面","Apply cover"),async () => {
        if (!selected.file) return select(selected);
        const data = await new Promise((resolve,reject)=>{
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(selected.file);
        });
        await select({mode:"import",data});
      },true);
      apply.disabled = true;
    },$("chooseCover"));
  };

  function size(n) {
    if (n < 1024) return n+" B";
    if (n < 1048576) return (n/1024).toFixed(1)+" KB";
    return (n/1048576).toFixed(1)+" MB";
  }
  function storage({limit,usage,protected:keep}) {
    actions.replaceChildren();
    const bytes = k=>usage[k]?.bytes||0;
    const total = bytes("hd")+bytes("thumb");
    const kinds = ["hd","thumb"];
    content.innerHTML = `<div class="cache-total"><strong>${size(total)}</strong><span>${tr("已用缓存","Cache used")}</span></div>
      <div class="cache-bar"></div>
      <div class="cache-list"></div>
      <label class="cache-limit">${tr("缓存上限","Storage limit")}<select></select></label>
      <label class="cache-option"><input type="checkbox" checked><span>${t("covers.skipLocal")}</span></label>
      <p class="cache-note">${tr("超过上限时优先清理最久未使用的高清缓存。","Oldest unused previews are cleared first when over the limit.")}</p>
      <p class="cache-note">${tr("外部导入","Imported covers")} · ${size(keep)} · ${tr("不参与清理","Kept separately")}</p>`;
    for (const [i,k] of kinds.entries()) {
      const label = document.createElement("label"), bar = document.createElement("i");
      bar.style.width = Math.min(100,100*bytes(k)/Math.max(1,total,limit*1048576))+"%";
      content.querySelector(".cache-bar").append(bar);
      label.innerHTML = `<input type="checkbox" value="${k}" ${bytes(k)?"":"disabled"}><i></i><span>${i?tr("缩略图","Thumbnails"):tr("高清预览","HD previews")} · ${usage[k]?.count||0}</span><b>${size(bytes(k))}</b>`;
      content.querySelector(".cache-list").append(label);
    }
    const dropdown = content.querySelector("select");
    for(const n of [256,512,1024,2048,5120,0]) dropdown.add(new Option(
      n===0?tr("不限","Unlimited"):n<1024?n+" MB":(n/1024)+" GB",n,false,n===limit));
    dropdown.onchange = async () => {
      const next = Number(dropdown.value);
      if (next && total > next*1048576 && !confirm(tr("降低上限将立即清理超额缓存，继续吗？","Lowering the limit clears excess cache now. Continue?"))) {
        dropdown.value = limit;
        return;
      }
      dropdown.disabled = true;
      try {
        const updated = await CoverImages.request({action:"limit",limit:next});
        if (dropdown.isConnected) storage(updated);
      } catch { dropdown.value = limit; fail(tr("保存失败","Could not save")); }
      finally { dropdown.disabled = false; }
    };
    const skipLocal = content.querySelector(".cache-option input");
    const checked = ()=>[...content.querySelectorAll(".cache-list input:checked")].map(el=>el.value);
    const clear = button("",async ()=>{
      if (!confirm(tr("仅清除所选缓存？原图和自定义封面会保留。","Clear selected cache? Original and custom images will be kept."))) return;
      const next = await CoverImages.request({action:"clear",kinds:checked()});
      if (clear.isConnected) storage(next);
    });
    const update = ()=>{
      const sum = checked().reduce((s,k)=>s+bytes(k),0);
      clear.disabled = !sum;
      clear.textContent = tr("清理","Clear")+" "+size(sum);
    };
    content.querySelector(".cache-list").onchange = update;
    update();
    const fill = button(t("covers.fill"),async ()=>{
      const ok = await startJob("/api/covers",{action:"fill",proxy:el.proxy.value,match_local:!skipLocal.checked},"covers.filling");
      if (ok) {
        dialog.close();
        el.jobControl.open = true;
      } else fail(taskError.textContent || tr("请等待其他任务结束","Wait for the current task to finish"));
    },true);
    fill.disabled = state.busy;
  }
  $("manageCache").onclick = () => {
    const menu = $("manageCache").closest("details");
    menu.open = false;
    open(t("covers.storage"), {action:"storage"}, storage, menu.querySelector("summary"));
  };
})();
