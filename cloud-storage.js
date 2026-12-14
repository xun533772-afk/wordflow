'use strict';
// Data stays under the original keys in guest mode. Account keys are isolated per user.
const WM_SYNC_KEYS = ['wordmoments-progress','wordmoments-notes','wordmoments-wrong','wordmoments-level','wordmoments-study-v1','wordmoments-favorites','wordmoments-activity-v1','wordmoments-preferences-v1','wordmoments-hide-install','wordmoments-accent','wordmoments-daily-goal','wordmoments-profile'];

const WM_NAMESPACE='wordmoments-cloud-user-v1:';
const WM_META_PREFIX='wordmoments-cloud-meta-v1:';
let wmActiveUser = ''; // Set only from Supabase Auth events.
function wmMappedKey(key,id=wmActiveUser){return id && key.startsWith('wordmoments-') ? `${WM_NAMESPACE}${id}:${key}` : key;}
function wmMeta(id=wmActiveUser){try{return JSON.parse(localStorage.getItem(WM_META_PREFIX+id))||{};}catch{return {};}}
function wmSetMeta(value,id=wmActiveUser){localStorage.setItem(WM_META_PREFIX+id,JSON.stringify(value));}
function wmFlagDirty(){if(!wmActiveUser)return;const meta=wmMeta();meta.dirty=true;meta.change=(Number(meta.change)||0)+1;wmSetMeta(meta);}
const wmStorage={
  getItem(key){return localStorage.getItem(wmMappedKey(key));},
  setItem(key,value){ if(wmActiveUser && WM_SYNC_KEYS.includes(key))wmFlagDirty();localStorage.setItem(wmMappedKey(key),value);if(wmActiveUser && WM_SYNC_KEYS.includes(key))window.dispatchEvent(new Event('wordflow-local-change'));},
  removeItem(key){if(wmActiveUser && WM_SYNC_KEYS.includes(key))wmFlagDirty();localStorage.removeItem(wmMappedKey(key));if(wmActiveUser && WM_SYNC_KEYS.includes(key))window.dispatchEvent(new Event('wordflow-local-change'));}
};
function wmReadSnapshot(id=wmActiveUser){const out={};for(const key of WM_SYNC_KEYS){const raw=localStorage.getItem(wmMappedKey(key,id));if(raw!==null){try{out[key]=JSON.parse(raw);}catch{throw Error('本地数据格式异常，请先导出备份');}}}return out;}
function wmInstallSnapshot(data,id=wmActiveUser){
  if(!id)throw Error('请先登录');
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('云端数据格式异常');
  const old={};for(const key of WM_SYNC_KEYS)old[key]=localStorage.getItem(wmMappedKey(key,id));
  try{for(const key of WM_SYNC_KEYS){const mapped=wmMappedKey(key,id);if(Object.prototype.hasOwnProperty.call(data,key))localStorage.setItem(mapped,JSON.stringify(data[key]));else localStorage.removeItem(mapped);}}
  catch(e){for(const key of WM_SYNC_KEYS)try{const mapped=wmMappedKey(key,id);if(old[key]===null)localStorage.removeItem(mapped);else localStorage.setItem(mapped,old[key]);}catch{}throw e;}
}
