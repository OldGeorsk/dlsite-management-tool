(() => {
  const STORAGE_KEY = "dlsite-tool.locale";
  const SUPPORTED = new Set(["zh-CN", "en"]);
  const zh = {
    "job.statusRetry": "暂时无法读取任务进度，正在重试。",
    "filter.more": "展开其他 {count} 项",
    "layout.resize": "调整侧栏宽度", "works.settings": "设置", "works.loading": "正在读取作品…",
    "works.emptyLibrary": "资料库暂无作品，请先扫描目录。", "works.retry": "重新加载", "table.work": "作品",
    "table.rating": "评分", "table.dataStatus": "资料状态", "page.label": "分页",
    "page.prev": "上一页", "page.next": "下一页", "page.count": "第 {page} / {total} 页",
    "detail.paths": "本地路径", "detail.metrics": "销量与评价", "detail.metadata": "作品资料",
    "cover.size": "封面尺寸", "cover.compact": "紧凑 72 × 54", "cover.standard": "标准 96 × 72",
    "cover.large": "清晰 120 × 90", "cover.hover": "悬停预览", "cover.unavailable": "封面无法加载",
    "cover.open": "查看封面：{title}",
    "common.chinese": "中文", "common.english": "English", "common.open": "打开", "common.addPath": "添加路径", "common.close": "关闭",
    "common.knownMissing": "{known} 已知 │ {missing} 缺失", "common.works": "{count} 部", "common.year": "{year} 年",
    "app.title": "DLsite 音声整理工具", "app.emptySummary": "本地缓存中暂无作品", "nav.label": "页面导航", "nav.works": "作品列表", "nav.stats": "资料库概览",
    "export.current": "导出当前结果", "export.all": "导出全库", "field.library": "音声库目录", "field.libraryPlaceholder": "粘贴完整目录路径",
    "field.proxy": "代理", "field.proxyPlaceholder": "例如 http://127.0.0.1:7892",
    "action.fetchAfterScan": "扫描后抓取官网信息", "action.scan": "扫描目录", "action.fetch": "补抓官网信息", "action.forceMetrics": "强制刷新已有指标", "action.metrics": "刷新销量与评价",
    "job.preparing": "任务准备中", "job.progressLabel": "任务进度", "job.currentRj": "当前 RJ：{rj}", "job.waiting": "等待任务开始", "job.running": "任务进行中", "job.lastError": "最近错误：{detail}",
    "search.title": "作品检索", "search.help": "当前分类任一匹配，不同分类与关键词同时满足。", "search.helpTags": "多选标签同时满足（交集），不同分类与关键词同时满足。", "search.clear": "清除全部条件", "search.keyword": "关键词", "search.keywordPlaceholder": "多个关键词用空格分隔",
    "search.status": "抓取状态", "search.allStatus": "全部状态", "search.sort": "排序", "search.newest": "发售日：最新优先", "search.ratingHigh": "平均评分：高到低", "search.ratingLow": "平均评分：低到高",
    "search.ratingCountHigh": "评价人数：多到少", "search.ratingCountLow": "评价人数：少到多", "search.advanced": "高级筛选", "search.pathContains": "本地路径包含", "search.pathPlaceholder": "输入完整路径或其中一部分",
    "table.rj": "RJ号", "table.localTitle": "本地标题", "table.officialTitle": "官网标题", "table.circle": "社团", "table.voiceActors": "声优", "table.releaseDate": "发售日", "table.tags": "标签",
    "table.sales": "总售出数", "table.average": "平均评分", "table.ratingCount": "评价人数", "table.paths": "路径", "table.status": "状态",
    "facet.circles": "社团", "facet.voice_actors": "声优", "facet.release_years": "发售年份", "facet.tags": "标签", "facet.search": "搜索{title}", "facet.selected": "已选 {count}", "facet.items": "{count} 项", "facet.empty": "没有匹配选项",
    "filter.keyword": "关键词：{value}", "filter.status": "状态：{value}", "filter.path": "路径：{value}", "filter.value": "{title}：{value}", "filter.sort": "排序：{value}", "filter.metric": "指标", "filter.current": "当前条件",
    "works.summary": "全库 {total} 个，当前结果 {matched} 个", "works.empty": "没有符合当前条件的作品，请调整筛选。", "works.noPath": "没有本地路径", "works.openPath": "点击进入作品目录", "works.pathUpdated": "本地路径已更新",
    "repair.title": "修复 {rj} 的本地路径", "repair.missing": "失效路径：{path}",
    "repair.manual": "手动补充路径", "repair.manualPlaceholder": "选择的目录自身必须包含 {rj}",
    "job.scanStarted": "扫描任务已启动", "job.fetchStarted": "补抓任务已启动", "job.metricsAllStarted": "全库指标刷新已启动", "job.metricsMissingStarted": "缺失指标刷新已启动", "job.startFailed": "任务启动失败", "job.missingId": "任务创建失败：缺少 job_id", "job.readFailed": "读取任务状态失败", "job.doneRefresh": "任务完成，列表已刷新", "job.failedRefresh": "任务失败，列表已刷新",
    "metric.refreshed": "指标刷新：{time}", "metric.error": "指标错误：{detail}", "error.worksRead": "读取作品列表失败", "error.session": "无法建立本地页面会话", "error.localPath": "本地路径操作失败", "error.statsRead": "读取统计失败", "error.statsSummary": "资料库统计读取失败", "error.unexpectedSummary": "操作失败", "error.details": "技术详情",
    "error.not_found": "请求的资源不存在", "error.invalid_json": "请求数据格式无效", "error.invalid_origin": "请求来源无效", "error.json_required": "请求必须使用 JSON", "error.session_expired": "页面会话已失效，请刷新页面", "error.path_not_owned": "该路径不属于当前作品", "error.open_directory": "无法打开该目录", "error.path_invalid": "补充路径不存在或不是目录", "error.path_rj_mismatch": "目录自身名称不包含当前作品的同一 RJ 号", "error.work_missing": "作品不存在", "error.scan_path_required": "请输入要扫描的文件夹路径", "error.force_boolean": "force 必须是布尔值", "error.job_missing": "任务不存在", "error.invalid_sort_field": "排序字段无效", "error.invalid_sort_direction": "排序方向必须是 asc 或 desc", "error.sort_field_required": "指定排序方向前必须选择排序字段", "error.invalid_release_year": "发售年份必须是四位数字", "error.invalid_status": "抓取状态无效", "error.unexpected": "操作失败",
    "status.未抓取": "未抓取", "status.成功": "成功", "status.部分成功": "部分成功", "status.失败": "失败",
    "stats.title": "资料库概览 │ DLsite 音声整理工具", "stats.heading": "资料库概览", "stats.loading": "正在读取本地资料库…", "stats.releaseYear": "发售年份", "stats.allYears": "全部年份", "stats.localPath": "本地路径", "stats.pathPlaceholder": "输入月份或目录片段", "stats.apply": "应用筛选", "stats.clear": "清除",
    "stats.summaryLabel": "资料库摘要", "stats.glance": "一眼概括", "stats.insightHeading": "你的收藏呈现出这些特征", "stats.rankingLabel": "收藏偏好排行", "stats.note": "占比以当前筛选后的全部唯一 RJ 为分母；一部作品可包含多个标签或声优，因此占比之和可能超过 100%。",
    "stats.releaseDistribution": "发售年份分布", "stats.fetchStatus": "抓取状态", "stats.allSummary": "全库共 {total} 部唯一 RJ 作品", "stats.filteredSummary": "全库 {all} 部，当前筛选 {total} 部", "stats.currentWorks": "当前作品", "stats.fullLibrary": "全库 {count} 部",
    "stats.coverage.tags": "标签覆盖", "stats.coverage.voice_actors": "声优覆盖", "stats.coverage.circles": "社团覆盖", "stats.ranking": "{title}排行", "stats.allRanking": "查看完整排名（{count}）", "stats.emptyRanking": "当前范围没有可统计的{title}数据。",
    "stats.noYears": "当前范围没有可解析的发售年份。", "stats.yearTip": "{year} 年：{count} 部（{percentage}%）", "stats.noWorks": "当前范围没有作品。", "stats.statusRatio": "抓取状态比例",
    "stats.insight.empty": "当前筛选条件下没有作品，可以调整年份、状态或路径。", "stats.insight.total": "当前视图包含 {total} 部唯一 RJ 作品。", "stats.insight.top": "最高频{dimension}是“{name}”，覆盖 {count} 部作品。", "stats.insight.year": "作品发售年份最集中在 {year} 年，共 {count} 部。", "stats.insight.coverage": "{dimension}覆盖率最低，为 {percentage}%，尚有 {missing} 部缺失。",
    "dimension.tags": "标签", "dimension.voice_actors": "声优", "dimension.circles": "社团", "dimension.release_year": "发售年份",
    "job.stage.preparing": "准备中", "job.stage.scan": "扫描目录", "job.stage.write": "写入缓存", "job.stage.fetch": "抓取官网信息", "job.stage.done": "完成",
    "job.message.created": "任务已创建", "job.message.completed": "任务完成", "job.message.failed": "任务失败", "job.message.scanning": "正在扫描目录", "job.message.scan_found": "扫描到 {count} 个作品，正在写入缓存", "job.message.scan_complete": "本次扫描识别 {count} 个作品",
    "job.message.fetch_preparing": "准备抓取 {total} 个作品", "job.message.fetch_none": "没有需要抓取的作品", "job.message.fetching": "正在抓取 {rj}", "job.message.progress": "已完成 {completed}/{total}", "job.message.metrics_preparing": "准备刷新 {total} 个作品的销量与评价", "job.message.metrics_none": "没有缺失销量或评价指标的作品", "job.message.metrics_refreshing": "正在刷新 {rj} 的销量与评价",
  };
  const en = {
    "job.statusRetry": "Task progress is temporarily unavailable. Retrying…",
    "filter.more": "Show {count} more",
    "layout.resize": "Resize sidebar", "works.settings": "Settings", "works.loading": "Loading works…",
    "works.emptyLibrary": "The library is empty. Scan a folder to add works.", "works.retry": "Reload", "table.work": "Work",
    "table.rating": "Rating", "table.dataStatus": "Metadata status", "page.label": "Pagination",
    "page.prev": "Previous", "page.next": "Next", "page.count": "Page {page} of {total}",
    "detail.paths": "Local paths", "detail.metrics": "Sales and ratings", "detail.metadata": "Work details",
    "cover.size": "Cover size", "cover.compact": "Compact 72 × 54", "cover.standard": "Standard 96 × 72",
    "cover.large": "Large 120 × 90", "cover.hover": "Hover preview", "cover.unavailable": "Cover unavailable",
    "cover.open": "View cover: {title}",
    "common.open": "Open", "common.addPath": "Add Path", "common.close": "Close",
    "app.title": "DLsite Audio Library Tool", "app.emptySummary": "No works in the local cache", "nav.label": "Page navigation", "nav.works": "Works", "nav.stats": "Library Overview",
    "export.current": "Export Current Results", "export.all": "Export Full Library", "field.library": "Audio Library Folder", "field.libraryPlaceholder": "Paste the full folder path", "field.proxy": "Proxy", "field.proxyPlaceholder": "For example, http://127.0.0.1:7892",
    "action.fetchAfterScan": "Fetch official information after scanning", "action.scan": "Scan Directory", "action.fetch": "Fetch Missing Metadata", "action.forceMetrics": "Force refresh existing metrics", "action.metrics": "Refresh Sales and Ratings",
    "job.preparing": "Preparing task", "job.progressLabel": "Task progress", "job.currentRj": "Current RJ: {rj}", "job.waiting": "Waiting for the task to start", "job.running": "Task in progress", "job.lastError": "Latest error: {detail}",
    "search.title": "Work Search", "search.help": "Values in this category use OR; different categories and keywords use AND.", "search.helpTags": "Selected tags must all match (AND), along with other filters and keywords.", "search.clear": "Clear All Filters", "search.keyword": "Keywords", "search.keywordPlaceholder": "Separate multiple keywords with spaces", "search.status": "Fetch Status", "search.allStatus": "All Statuses", "search.sort": "Sort", "search.newest": "Release Date: Newest First", "search.ratingHigh": "Average Rating: High to Low", "search.ratingLow": "Average Rating: Low to High", "search.ratingCountHigh": "Rating Count: High to Low", "search.ratingCountLow": "Rating Count: Low to High", "search.advanced": "Advanced Filters", "search.pathContains": "Local Path Contains", "search.pathPlaceholder": "Enter a full path or part of one",
    "table.rj": "RJ ID", "table.localTitle": "Local Title", "table.officialTitle": "Official Title", "table.circle": "Circle", "table.voiceActors": "Voice Actors", "table.releaseDate": "Release Date", "table.tags": "Tags", "table.sales": "Sales", "table.average": "Average Rating", "table.ratingCount": "Rating Count", "table.paths": "Paths", "table.status": "Status",
    "facet.circles": "Circles", "facet.voice_actors": "Voice Actors", "facet.release_years": "Release Years", "facet.tags": "Tags", "facet.search": "Search {title}", "facet.selected": "{count} selected", "facet.items": "{count} items", "facet.empty": "No matching options",
    "filter.keyword": "Keyword: {value}", "filter.status": "Status: {value}", "filter.path": "Path: {value}", "filter.value": "{title}: {value}", "filter.sort": "Sort: {value}", "filter.metric": "Metric", "filter.current": "Active Filters",
    "works.summary": "{total} works in library; {matched} results", "works.empty": "No works match the current filters.", "works.noPath": "No local paths", "works.openPath": "Open work folder", "works.pathUpdated": "Local paths updated",
    "repair.title": "Repair local paths for {rj}", "repair.missing": "Missing path: {path}", "repair.manual": "Manual path", "repair.manualPlaceholder": "The selected folder name must contain {rj}",
    "job.scanStarted": "Scan task started", "job.fetchStarted": "Metadata task started", "job.metricsAllStarted": "Full metrics refresh started", "job.metricsMissingStarted": "Missing metrics refresh started", "job.startFailed": "Could not start task", "job.missingId": "Task creation failed: missing job_id", "job.readFailed": "Could not read task status", "job.doneRefresh": "Task completed; list refreshed", "job.failedRefresh": "Task failed; list refreshed",
    "metric.refreshed": "Metrics refreshed: {time}", "metric.error": "Metrics error: {detail}", "error.worksRead": "Could not load works", "error.session": "Could not create a local page session", "error.localPath": "Local path operation failed", "error.statsRead": "Could not load statistics", "error.statsSummary": "Could not load library statistics", "error.unexpectedSummary": "The operation failed", "error.details": "Technical details",
    "error.not_found": "The requested resource was not found", "error.invalid_json": "The request data is invalid", "error.invalid_origin": "The request origin is invalid", "error.json_required": "The request must use JSON", "error.session_expired": "The page session has expired; refresh the page", "error.path_not_owned": "This path does not belong to the current work", "error.open_directory": "Could not open the folder", "error.path_invalid": "The additional path does not exist or is not a folder", "error.path_rj_mismatch": "The folder name does not contain the same RJ ID", "error.work_missing": "The work does not exist", "error.scan_path_required": "Enter a folder to scan", "error.force_boolean": "force must be a boolean", "error.job_missing": "The task does not exist", "error.invalid_sort_field": "Invalid sort field", "error.invalid_sort_direction": "Sort direction must be asc or desc", "error.sort_field_required": "Select a sort field before specifying a direction", "error.invalid_release_year": "Release year must contain four digits", "error.invalid_status": "Invalid fetch status", "error.unexpected": "The operation failed",
    "status.未抓取": "Not Fetched", "status.成功": "Success", "status.部分成功": "Partial Success", "status.失败": "Failed",
    "stats.title": "Library Overview │ DLsite Audio Library Tool", "stats.heading": "Library Overview", "stats.loading": "Loading the local library…", "stats.releaseYear": "Release Year", "stats.allYears": "All Years", "stats.localPath": "Local Path", "stats.pathPlaceholder": "Enter a month or folder fragment", "stats.apply": "Apply Filters", "stats.clear": "Clear", "stats.summaryLabel": "Library summary", "stats.glance": "AT A GLANCE", "stats.insightHeading": "What your collection looks like", "stats.rankingLabel": "Collection preference rankings", "stats.note": "Percentages use all unique RJ works in the current result as the denominator. A work may have multiple tags or voice actors, so percentages may total more than 100%.", "stats.releaseDistribution": "Release Year Distribution", "stats.fetchStatus": "Fetch Status", "stats.allSummary": "{total} unique RJ works in the library", "stats.filteredSummary": "{all} works in library; {total} in current filter", "stats.currentWorks": "Current Works", "stats.fullLibrary": "{count} in full library", "stats.coverage.tags": "Tag Coverage", "stats.coverage.voice_actors": "Voice Actor Coverage", "stats.coverage.circles": "Circle Coverage", "stats.ranking": "{title} Ranking", "stats.allRanking": "View full ranking ({count})", "stats.emptyRanking": "No {title} data is available in the current range.", "stats.noYears": "No parseable release years in the current range.", "stats.yearTip": "{year}: {count} works ({percentage}%)", "stats.noWorks": "No works in the current range.", "stats.statusRatio": "Fetch status distribution",
    "stats.insight.empty": "No works match the current filters. Adjust the year, status, or path.", "stats.insight.total": "The current view contains {total} unique RJ works.", "stats.insight.top": "The most frequent {dimension} is “{name}”, covering {count} works.", "stats.insight.year": "Works are most concentrated in {year}, with {count} releases.", "stats.insight.coverage": "{dimension} has the lowest coverage at {percentage}%, with {missing} works missing data.", "dimension.tags": "tag", "dimension.voice_actors": "voice actor", "dimension.circles": "circle", "dimension.release_year": "release year",
    "job.stage.preparing": "Preparing", "job.stage.scan": "Scanning Directory", "job.stage.write": "Writing Cache", "job.stage.fetch": "Fetching Official Information", "job.stage.done": "Done", "job.message.created": "Task created", "job.message.completed": "Task completed", "job.message.failed": "Task failed", "job.message.scanning": "Scanning directory", "job.message.scan_found": "Found {count} works; writing cache", "job.message.scan_complete": "Scan identified {count} works", "job.message.fetch_preparing": "Preparing to fetch {total} works", "job.message.fetch_none": "No works need metadata", "job.message.fetching": "Fetching {rj}", "job.message.progress": "Completed {completed}/{total}", "job.message.metrics_preparing": "Preparing to refresh sales and ratings for {total} works", "job.message.metrics_none": "No sales or rating metrics are missing", "job.message.metrics_refreshing": "Refreshing sales and ratings for {rj}",
  };
  Object.assign(zh, {
    "stats.brand": "DLsite 音声库", "stats.subtitle": "当前收藏的规模、分布与资料完整度。", "stats.unit": "统计单位：唯一 RJ 作品", "stats.retry": "重新加载",
    "stats.workUnit": "部", "stats.entryUnit": "项", "stats.entries.circles": "社团条目", "stats.entries.voice_actors": "声优条目", "stats.entries.tags": "标签条目",
    "stats.releaseHint": "作品发行分布", "stats.yearAction": "点击柱形，筛选该年份", "stats.yearsKnown": "年份已知 {known} 部 │ 缺失 {missing} 部",
    "stats.statusHint": "每部作品只属于一种状态", "stats.statusLink": "查看{status}的 {count} 部作品，占 {percentage}%", "stats.statusFoot": "成功 {percentage}% │ 其余 {count} 部为部分成功、失败或未抓取；点击图例查看作品。", "stats.emptyStatus": "暂无作品，环图保留为空；没有可计算的状态占比。",
    "stats.completeness": "资料完整度", "stats.coverageHint": "按字段独立计算", "stats.known": "已知 {count}", "stats.missing": "缺失 {count}", "stats.coverageValue": "覆盖率 {percentage}%",
    "stats.emptyCoverage": "暂无作品，覆盖率显示 0%；已知与缺失均为 0。", "stats.fullCoverage": "四项字段均已覆盖当前作品。", "stats.lowCoverage": "{dimension}覆盖率最低：{percentage}%，{missing} 部尚无该字段；字段缺失不代表抓取失败。",
    "stats.rankCount": "{count} 项 │ 按作品数", "stats.searchEmpty": "没有匹配项，请换个关键词。",
    "stats.emptyLibrary": "资料库还是空的", "stats.emptyLibraryHelp": "前往作品列表，扫描本地音声目录后即可查看收藏概览。", "stats.noMatch": "没有符合条件的作品", "stats.noMatchHelp": "试试清除筛选，或换一个年份、状态和路径片段。",
  });
  Object.assign(en, {
    "stats.brand": "DLsite Audio Library", "stats.subtitle": "Your collection's size, distribution, and metadata coverage.", "stats.unit": "Counted by unique RJ work", "stats.retry": "Reload",
    "stats.workUnit": "works", "stats.entryUnit": "entries", "stats.entries.circles": "Distinct Circles", "stats.entries.voice_actors": "Distinct Voice Actors", "stats.entries.tags": "Distinct Tags",
    "stats.releaseHint": "Release distribution", "stats.yearAction": "Select a bar to filter by year", "stats.yearsKnown": "Year known: {known} │ Missing: {missing}",
    "stats.statusHint": "One status per work", "stats.statusLink": "View {count} works with status {status}, {percentage}%", "stats.statusFoot": "Success: {percentage}% │ {count} other works are partial, failed, or unfetched. Select a status to view works.", "stats.emptyStatus": "No works; the ring is empty and no status share can be calculated.",
    "stats.completeness": "Metadata Coverage", "stats.coverageHint": "Each field counted separately", "stats.known": "Known: {count}", "stats.missing": "Missing: {count}", "stats.coverageValue": "Coverage: {percentage}%",
    "stats.emptyCoverage": "No works; coverage is 0%, with 0 known and 0 missing.", "stats.fullCoverage": "All four fields cover every work in this view.", "stats.lowCoverage": "Lowest coverage: {dimension}, {percentage}% ({missing} missing). Missing fields do not imply fetch failure.",
    "stats.rankCount": "{count} entries │ By works", "stats.searchEmpty": "No matching entries. Try another search.",
    "stats.emptyLibrary": "Your library is empty", "stats.emptyLibraryHelp": "Go to the work list and scan a local audio folder to see your collection here.", "stats.noMatch": "No works match these filters", "stats.noMatchHelp": "Clear the filters, or try another year, status, or path fragment.",
  });
  Object.assign(zh, {
    "roots.title": "目录与扫描管理", "roots.empty": "还没有配置扫描目录。", "roots.add": "添加目录",
    "roots.scan": "开始后台扫描", "roots.enabledCount": "已启用 {count} 个", "roots.enabled": "已启用",
    "roots.disabled": "已停用", "roots.enable": "启用", "roots.disable": "停用", "roots.remove": "移除",
    "error.scan_roots_required": "请先启用至少一个扫描目录。", "error.scan_root_absolute": "请输入完整的目录路径。",
    "error.scan_root_action": "扫描目录操作无效", "action.update": "数据更新", "export.menu": "Excel 导出",
    "view.label": "作品视图", "view.list": "列表", "view.gallery": "画廊", "view.results": "作品检索结果",
    "page.size": "每页", "page.number": "页码", "page.go": "跳页", "table.salesRatings": "评分／销量",
    "tags.expand": "展开其余 {count} 个标签", "tags.collapse": "收起标签", "detail.choosePath": "请选择要打开的目录。",
    "detail.play": "播放",
    "detail.openFolder": "打开文件夹",
    "job.idle": "暂无任务", "job.currentRoot": "当前目录：{path}", "job.message.scan_partial": "部分目录扫描失败",
    "job.rootSummary": "已完成 {ok} / {total} 个目录，入库 {works} 部作品",
    "common.cancel": "取消",
    "cleanup.title": "清理失效路径",
    "cleanup.checking": "正在核实本地路径…",
    "cleanup.summary": "将移除 {works} 部作品的 {paths} 条失效路径记录。",
    "cleanup.empty": "没有可安全清理的路径。",
    "cleanup.protected": "已保护 {protected} 部作品的路径，未找到其他有效目录或无法核实路径状态。",
    "cleanup.note": "仅移除数据库中的失效路径记录。保留作品和磁盘文件，此操作无法撤销。",
    "cleanup.confirm": "确认清理",
    "cleanup.changed": "路径状态已变化，请关闭后重新预览。",
    "cleanup.done": "已清理 {paths} 条失效路径记录。",
    "roots.sidebarTitle": "已关联目录", "roots.addShort": "+ 添加", "roots.allWorks": "全部作品",
    "roots.unowned": "未归属 / 历史路径", "roots.unownedTag": "未归属路径",
    "roots.pendingScan": "待扫描", "roots.offline": "离线", "roots.online": "在线",
    "roots.rescanOld": "重扫旧目录", "roots.scanNew": "扫描新目录 ({count})",
    "roots.noNewRoots": "无待扫新目录", "roots.scanAll": "全量从头扫描 ({count})",
    "roots.scanOne": "扫描此目录", "roots.scanThisNew": "仅扫描此新目录", "roots.rescanThis": "重新扫描此目录",
    "roots.viewAll": "查看全部", "roots.workCount": "{count} 部作品",
    "roots.lastScanned": "上次扫描：{time}", "roots.neverScanned": "尚未扫描",
    "roots.lastError": "上次异常：{error}", "roots.unownedSummary": "以下 {count} 个历史父目录未纳入扫描管理。",
    "roots.adopt": "+ 纳入扫描管理", "roots.addTitle": "添加扫描目录",
    "roots.scanAfterAdd": "添加后仅扫描此新目录", "roots.removeTitle": "移除扫描目录",
    "roots.removeDesc": "当前该目录下关联 {count} 部唯一 RJ 作品。",
    "roots.removeNote": "仅停止后续扫描，库中已有的作品记录与本地路径会完整保留，并归入「未归属 / 历史路径」。",
    "roots.confirmRemove": "确认移除", "roots.overlapTitle": "目录已添加，但检测到父子路径重叠：",
    "roots.overlapChild": "属于已配置目录 {path} 的子目录",
    "roots.overlapParent": "包含已配置目录 {path}",
    "roots.toggleChildren": "展开或收起 {name} 的子目录",
    "roots.sortLabel": "目录排序方式", "roots.sortName": "名称 A–Z", "roots.sortCreated": "创建时间",
    "roots.sortAsc": "当前升序，点击切换为降序", "roots.sortDesc": "当前降序，点击切换为升序",
    "filter.root": "目录：{value}", "filter.unowned": "目录：未归属 / 历史路径",
    "error.scan_root_missing": "扫描目录不存在或不是文件夹",
    "error.scan_no_new_roots": "没有待扫描的新目录",
    "error.scan_scope_invalid": "扫描范围无效",
    "error.scan_root_unknown": "指定的扫描目录不在已配置列表中",
  });
  Object.assign(en, {
    "roots.title": "Folders & Scanning", "roots.empty": "No scan folders configured.", "roots.add": "Add Folder",
    "roots.scan": "Start Background Scan", "roots.enabledCount": "{count} enabled", "roots.enabled": "Enabled",
    "roots.disabled": "Disabled", "roots.enable": "Enable", "roots.disable": "Disable", "roots.remove": "Remove",
    "error.scan_roots_required": "Enable at least one scan folder first.", "error.scan_root_absolute": "Enter the full folder path.",
    "error.scan_root_action": "Invalid scan folder action", "action.update": "Update Data", "export.menu": "Export Excel",
    "view.label": "Work view", "view.list": "List", "view.gallery": "Gallery", "view.results": "Work search results",
    "page.size": "Per page", "page.number": "Page number", "page.go": "Go", "table.salesRatings": "Rating / Sales",
    "tags.expand": "Show {count} more tags", "tags.collapse": "Show fewer tags", "detail.choosePath": "Choose a folder to open.",
    "detail.play": "Play",
    "detail.openFolder": "Open Folder",
    "job.idle": "No task yet", "job.currentRoot": "Current folder: {path}", "job.message.scan_partial": "Some folders could not be scanned",
    "job.rootSummary": "Folders scanned {ok}/{total} │ Works saved {works}",
    "common.cancel": "Cancel",
    "cleanup.title": "Clean up missing paths",
    "cleanup.checking": "Checking local paths…",
    "cleanup.summary": "Path records to remove: {paths}. Works affected: {works}.",
    "cleanup.empty": "No paths can be safely removed.",
    "cleanup.protected": "Works with protected paths: {protected}. No other valid folder was found or the path could not be verified.",
    "cleanup.note": "Only missing path records will be removed from the database. Works and files stay intact. This cannot be undone.",
    "cleanup.confirm": "Confirm cleanup",
    "cleanup.changed": "Paths changed. Close this dialog and preview again.",
    "cleanup.done": "Missing path records removed: {paths}.",
    "roots.sidebarTitle": "Linked Folders", "roots.addShort": "+ Add", "roots.allWorks": "All Works",
    "roots.unowned": "Unowned / Legacy", "roots.unownedTag": "Unowned Path",
    "roots.pendingScan": "Pending", "roots.offline": "Offline", "roots.online": "Online",
    "roots.rescanOld": "Rescan old roots", "roots.scanNew": "Scan New ({count})",
    "roots.noNewRoots": "No new folders", "roots.scanAll": "Full Rescan ({count})",
    "roots.scanOne": "Scan this folder", "roots.scanThisNew": "Scan New Folder", "roots.rescanThis": "Rescan Folder",
    "roots.viewAll": "View All", "roots.workCount": "{count} works",
    "roots.lastScanned": "Last scan: {time}", "roots.neverScanned": "Not scanned yet",
    "roots.lastError": "Last error: {error}", "roots.unownedSummary": "{count} legacy parent folders are outside scan management:",
    "roots.adopt": "+ Add to Scan", "roots.addTitle": "Add Scan Folder",
    "roots.scanAfterAdd": "Scan only this new folder after adding", "roots.removeTitle": "Remove Scan Folder",
    "roots.removeDesc": "{count} unique RJ works are currently linked under this folder.",
    "roots.removeNote": "This only stops future scans. Existing works and local paths remain in your library under Unowned / Legacy.",
    "roots.confirmRemove": "Remove Folder", "roots.overlapTitle": "Folder added with parent-child overlap:",
    "roots.overlapChild": "Subfolder of configured root {path}",
    "roots.overlapParent": "Contains configured root {path}",
    "roots.toggleChildren": "Toggle subfolders of {name}",
    "roots.sortLabel": "Folder sort order", "roots.sortName": "Name A–Z", "roots.sortCreated": "Created time",
    "roots.sortAsc": "Ascending — click to switch to descending", "roots.sortDesc": "Descending — click to switch to ascending",
    "filter.root": "Folder: {value}", "filter.unowned": "Folder: Unowned / Legacy",
    "error.scan_root_missing": "Folder does not exist or is not a directory",
    "error.scan_no_new_roots": "No unscanned new folders",
    "error.scan_scope_invalid": "Invalid scan scope",
    "error.scan_root_unknown": "Selected folder is not in configured scan roots",
  });
  Object.assign(zh, {
    "theme.switch": "切换配色", "theme.warm": "暖白琥珀", "theme.classic": "黑白黄",
    "library.title": "作品档案库", "sort.sales": "销量", "scan.options": "扫描设置",
    "sort.early": "最早优先，点击切换为最新优先", "sort.late": "最新优先，点击切换为最早优先",
    "detail.previous": "上一部 (↑)", "detail.next": "下一部 (↓)", "detail.pin": "固定分屏", "detail.unpin": "取消固定",
    "path.confirm": "添加此路径并保留原路径？", "search.reset": "清除搜索", "roots.added": "已添加目录",
    "works.empty": "没有匹配的作品", "search.keywordPlaceholder": "搜索作品、RJ、社团或声优",
    "facet.matched": "当前匹配 {matched} / {total}", "facet.clearOne": "清除已选",
    "facet.selectedWithItems": "已选 {count} │ {items} 项",
    "detail.copyRj": "复制 RJ", "detail.copiedRj": "已复制 {rj}",
    "nav.folders": "目录管理", "folders.title": "目录管理", "folders.viewWorks": "查看作品",
    "folders.backToWorks": "返回作品列表", "folders.manage": "管理目录",
    "folders.unownedSection": "未归属 / 历史路径目录",
    "folders.summary": "{total} 个目录 │ {enabled} 已启用 │ {pending} 待扫描",
    "job.cancel": "取消任务",
    "job.cancelling": "正在停止…",
    "job.stage.cancelled": "已取消",
    "job.message.cancelling": "正在停止任务，已完成进度将保留",
    "job.message.cancelled": "任务已取消，已保留 {completed}/{total} 部已完成进度",
    "job.message.rate_limited": "触发官网限流，等待 {seconds} 秒后继续",
    "job.message.rate_limit_stopped": "连续触发官网限流已暂停，已保留 {completed}/{total} 部进度"
  });
  Object.assign(en, {
    "theme.switch": "Switch palette", "theme.warm": "Amber", "theme.classic": "Classic",
    "library.title": "Audio archive", "sort.sales": "Sales", "scan.options": "Scan options",
    "sort.early": "Oldest first. Show newest first", "sort.late": "Newest first. Show oldest first",
    "detail.previous": "Previous work (↑)", "detail.next": "Next work (↓)", "detail.pin": "Pin panel", "detail.unpin": "Unpin",
    "path.confirm": "Add this path and keep existing paths?", "search.reset": "Clear search", "roots.added": "Folder added",
    "works.empty": "No matching works", "search.keywordPlaceholder": "Search titles, RJ IDs, circles or voices",
    "facet.matched": "Matched {matched} / {total}", "facet.clearOne": "Clear selected",
    "facet.selectedWithItems": "{count} selected │ {items}",
    "detail.copyRj": "Copy RJ", "detail.copiedRj": "Copied {rj}",
    "nav.folders": "Folders", "folders.title": "Folders & Scanning", "folders.viewWorks": "View Works",
    "folders.backToWorks": "Back to Works", "folders.manage": "Manage Folders",
    "folders.unownedSection": "Unowned / Legacy Parent Folders",
    "folders.summary": "{total} folders │ {enabled} enabled │ {pending} pending",
    "job.cancel": "Cancel task",
    "job.cancelling": "Stopping…",
    "job.stage.cancelled": "Cancelled",
    "job.message.cancelling": "Stopping task; saved progress will be kept",
    "job.message.cancelled": "Task cancelled; kept {completed}/{total} completed works",
    "job.message.rate_limited": "Rate-limited by DLsite; waiting {seconds}s before continuing",
    "job.message.rate_limit_stopped": "Paused after repeated rate limits; kept {completed}/{total} works"
  });
  Object.assign(zh, {
    "covers.storage":"封面缓存", "covers.change":"更换封面", "covers.fill":"补齐封面",
    "covers.filling":"正在检查封面…", "covers.progress":"暂不可用 {failed} 部",
    "covers.partial":"补齐完成，{failed} 部暂无可用封面", "covers.rate":"官网限制了请求，请稍后再试"
  });
  Object.assign(en, {
    "covers.storage":"Cover cache", "covers.change":"Change cover", "covers.fill":"Fill cover cache",
    "covers.filling":"Checking covers…", "covers.progress":"{failed} unavailable",
    "covers.partial":"Finished with {failed} unavailable covers", "covers.rate":"Rate limited. Try again later."
  });
  const messages = { "zh-CN": zh, en };
  function detect(storage = window.localStorage, language = navigator.language) {
    let saved = "";
    try { saved = storage.getItem(STORAGE_KEY) || ""; } catch (_) { /* unavailable */ }
    if (SUPPORTED.has(saved)) return saved;
    return String(language || "").toLowerCase().startsWith("zh") ? "zh-CN" : "en";
  }
  let locale = detect();
  function format(template, params = {}) { return String(template).replace(/\{(\w+)\}/g, (_match, key) => params[key] ?? `{${key}}`); }
  function t(key, params = {}) { return format(messages[locale][key] ?? messages["zh-CN"][key] ?? key, params); }
  function apply(root = document) {
    document.documentElement.lang = locale;
    root.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(node.dataset.i18n); });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
    root.querySelectorAll("[data-i18n-aria]").forEach((node) => { node.setAttribute("aria-label", t(node.dataset.i18nAria)); });
    root.querySelectorAll("[data-locale]").forEach((node) => { node.setAttribute("aria-pressed", String(node.dataset.locale === locale)); });
  }
  function setLocale(next) {
    if (!SUPPORTED.has(next) || next === locale) return;
    locale = next;
    try { window.localStorage.setItem(STORAGE_KEY, locale); } catch (_) { /* unavailable */ }
    apply();
    window.dispatchEvent(new CustomEvent("localechange", { detail: { locale } }));
  }
  function bindSwitcher(root = document) { root.querySelectorAll("[data-locale]").forEach((node) => node.addEventListener("click", () => setLocale(node.dataset.locale))); apply(root); }
  window.I18n = { STORAGE_KEY, detect, t, apply, setLocale, bindSwitcher, get locale() { return locale; } };
})();
