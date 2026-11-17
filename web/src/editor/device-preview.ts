export const devicePresets = [
  {id:'desktop',label:'桌面 1440',width:1440,height:900},
  {id:'laptop',label:'笔记本 1366',width:1366,height:768},
  {id:'tablet',label:'平板 768',width:768,height:1024},
  {id:'large',label:'大屏 1920',width:1920,height:1080},
  {id:'phone',label:'手机 375',width:375,height:812},
] as const;
/** Only our own saved-draft route. No URL, origin, HTML or executable content input. */
export function devicePreviewHref(reportId:string,pageId?:string) {
  if (!reportId || reportId === '.' || reportId === '..') throw new Error('无效的报表标识');
  return `/device-preview/${encodeURIComponent(reportId)}${pageId ? '?'+new URLSearchParams({page:pageId}) : ''}`;
}
