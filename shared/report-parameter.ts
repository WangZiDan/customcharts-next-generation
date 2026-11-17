import type { Cell, FieldRef, ModelDoc, Page } from './types.ts';
export const parameterField = (value:unknown):value is FieldRef => !!value && typeof value==='object' && typeof (value as FieldRef).table==='string' && typeof (value as FieldRef).column==='string' && (value as FieldRef).table.length>0 && (value as FieldRef).table.length<=200 && (value as FieldRef).column.length>0 && (value as FieldRef).column.length<=200;
export const parameterColumn=(model:ModelDoc,field:FieldRef)=>model.tables.find(t=>t.id===field.table)?.columns.find(c=>c.name===field.column);
export const parameterValue=(type:string,value:unknown):value is Cell=>type==='number'?typeof value==='number'&&Number.isFinite(value):type==='string'&&typeof value==='string'&&value.length>0&&value.length<=200;
export const acceptedParameter=(page:Page,model:ModelDoc)=>parameterField(page.acceptParameter)&&['number','string'].includes(parameterColumn(model,page.acceptParameter)?.dataType??'')?page.acceptParameter:undefined;
