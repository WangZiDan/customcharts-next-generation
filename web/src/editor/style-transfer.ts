import type {VisualType} from '../../../shared/types.ts';
import {safeStyle,STYLE_TYPES,type StyleTemplate} from './style-templates.ts';
export const STYLE_FILE_LIMIT=8192;
export interface PortableStyle {name:string;type:VisualType;format:StyleTemplate['format']}
const plain=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v) && Object.getPrototypeOf(v)===Object.prototype;
function identical(a:unknown,b:unknown):boolean {
 if(plain(a)&&plain(b))return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>!['__proto__','prototype','constructor'].includes(k)&&Object.hasOwn(b,k)&&identical(a[k],b[k]));
 return a===b;
}
function validate(value:unknown):PortableStyle {
 if(!plain(value)||Object.keys(value).length!==3||!['name','type','format'].every(k=>Object.hasOwn(value,k)))throw Error('模板只允许名称、组件类型和纯样式。');
 if(typeof value.name!=='string'||!value.name.trim()||value.name.length>40||/[<>\u0000-\u001f\u007f]/.test(value.name))throw Error('名称须为1–40个普通字符，不含HTML或控制字符。');
 if(!STYLE_TYPES.includes(value.type as VisualType))throw Error('此组件类型不支持个人样式交换。');
 const type=value.type as VisualType,format=safeStyle(value.format,type);
 if(!plain(value.format)||!Object.keys(format).length||!identical(value.format,format))throw Error('包含未知、无效或不属于该组件的样式；字段、数据、事件、表达式和链接均不允许。');
 return {name:value.name.trim(),type,format};
}
export function parseStyleFile(raw:string):PortableStyle {
 if(new TextEncoder().encode(raw).byteLength>STYLE_FILE_LIMIT)throw Error('样式文件不能超过8 KiB。');
 let value:unknown;try{value=JSON.parse(raw);}catch{throw Error('文件不是有效的JSON样式。');}
 if(!plain(value)||Object.keys(value).length!==3||value.kind!=='customcharts-personal-style'||value.version!==1||!Object.hasOwn(value,'template'))throw Error('不支持的样式文件版本或结构。');
 return validate(value.template);
}
export function serializeStyleFile(template:StyleTemplate):string {
 // IDs and all non-allowlisted properties never leave this account/browser.
 const portable=validate({name:template.name,type:template.type,format:safeStyle(template.format,template.type)});
 const raw=JSON.stringify({kind:'customcharts-personal-style',version:1,template:portable},null,2);
 parseStyleFile(raw);return raw;
}
export function appendImportedStyle(existing:StyleTemplate[],incoming:PortableStyle,newId:string):StyleTemplate[] {
 const item=validate(incoming);
 if(existing.length>=20)throw Error('最多保存20个个人样式，请先自行删除不再需要的样式。');
 if(!/^[a-zA-Z0-9-]{1,64}$/.test(newId)||existing.some(x=>x.id===newId))throw Error('无法创建独立样式标识，请重试。');
 return [...existing,{...item,id:newId}];
}
