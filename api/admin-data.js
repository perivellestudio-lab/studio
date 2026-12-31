import { isAdmin, supabaseConfig, supabaseHeaders, hasTrustedOrigin } from "./_admin.js";
import "../assets/js/content-registry.js";

const REGISTRY = globalThis.PV_CONTENT_REGISTRY;

const STATUSES=["Awaiting Review","Quotation Sent","Awaiting Payment","In Production","Revision","Completed","On Hold","Cancelled","Waiting for client response","Demo ready — Awaiting feedback","Preparing final delivery"];
const PAYMENT_STATUSES=["Unpaid","Partially paid","Paid","Refunded"];
const STATUS_NOTES={
  "Awaiting Review":"Request received",
  "Quotation Sent":"Check Discord",
  "Awaiting Payment":"Payment required",
  "In Production":"Work in progress",
  "Revision":"Adjustments in progress",
  "Completed":"Final files ready",
  "On Hold":"Temporarily paused",
  "Cancelled":"Request cancelled",
  "Waiting for client response":"Waiting for client response",
  "Demo ready — Awaiting feedback":"Demo ready — Awaiting feedback",
  "Preparing final delivery":"Preparing final delivery"
};
const KEYS=["service_prices","studio_links","portfolio_videos","portfolio_categories","featured_portfolio","studio_producers","freebies","commission_status","audio_player","site_identity"];
async function db(path,options={}) {
  const {url,key}=supabaseConfig();
  return fetch(url+"/rest/v1/"+path,{...options,headers:supabaseHeaders(key,{"Content-Type":"application/json",...(options.headers||{})})});
}
const isVersionInt=(value,min)=>Number.isSafeInteger(value)&&value>=min;
/* Website Content RPCs (Stage 2B2). PostgREST surfaces the SQLSTATE in
   the error body's code field: 40001 = optimistic-concurrency conflict,
   P0002 = version not found, 22023 = invalid input. */
async function contentRpc(res,name,args,shape) {
  const response=await db("rpc/"+name,{method:"POST",body:JSON.stringify(args)});
  let payload=null;
  try{payload=await response.json()}catch{payload=null}
  if(response.ok){
    const version=typeof payload==="number"?payload:Number(payload);
    if(!Number.isSafeInteger(version))return res.status(502).json({ok:false,message:"Content service returned an invalid version."});
    return res.status(200).json({ok:true,page:args.p_page_key,...shape(version)});
  }
  const code=payload&&typeof payload==="object"?String(payload.code||""):"";
  const detail=payload&&typeof payload==="object"?String(payload.message||""):"";
  if(code==="40001"||response.status===409)
    return res.status(409).json({ok:false,message:"This page changed since you loaded it. Reload Website Content and try again."});
  if(code==="P0002"||/version not found/i.test(detail))
    return res.status(404).json({ok:false,message:"That published version was not found."});
  if(code==="22023"||response.status===400)
    return res.status(400).json({ok:false,message:"Invalid Website Content request."});
  return res.status(502).json({ok:false,message:"Could not save Website Content. Check the database schema and try again."});
}
export default async function handler(req,res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Cookie");
  if (!isAdmin(req)) return res.status(401).json({ok:false,message:"Please sign in to the admin dashboard."});
  if (req.method === "PATCH" && !hasTrustedOrigin(req)) return res.status(403).json({ok:false,message:"Origin not allowed."});
  const {url,key}=supabaseConfig();
  if (!url||!key) return res.status(503).json({ok:false,message:"Supabase server configuration is missing."});
  if (req.method==="GET") {
    /* Lazy Website Content (F-04): the dashboard load reads orders +
       settings only, so a drafts/versions failure can never take the
       whole dashboard down. The editor fetches its drafts when first
       opened (?resource=website-content) and one page's version
       history only when that history is expanded
       (?resource=content-versions&page=<page>). */
    const query=new URL(req.url||"/api/admin-data","http://admin.local").searchParams;
    const resource=query.get("resource")||"";
    try {
      if(resource==="website-content") {
        const [settingsResponse,draftsResponse]=await Promise.all([
          db("studio_settings?select=setting_key,setting_value"),
          db("content_drafts?select=page_key,content,base_version,draft_version,updated_at&order=updated_at.desc")
        ]);
        if (!settingsResponse.ok||!draftsResponse.ok) throw new Error("Website Content read failed");
        const [rows,contentDrafts]=await Promise.all([settingsResponse.json(),draftsResponse.json()]);
        const settings={}; for(const row of rows) settings[row.setting_key]=row.setting_value;
        return res.status(200).json({ok:true,settings,contentDrafts});
      }
      if(resource==="content-versions") {
        const page=query.get("page")||"";
        if(!REGISTRY.getPage(page))return res.status(400).json({ok:false,message:"Unknown content page."});
        const versionsResponse=await db("content_versions?select=page_key,version_number,content,published_by,published_at&page_key=eq."+encodeURIComponent(page)+"&order=version_number.desc&limit=20");
        if (!versionsResponse.ok) throw new Error("Version history read failed");
        return res.status(200).json({ok:true,page,contentVersions:await versionsResponse.json()});
      }
      if(resource) return res.status(400).json({ok:false,message:"Unknown dashboard resource."});
      const [ordersResponse,settingsResponse]=await Promise.all([
        db("commission_requests?select=*&order=created_at.desc&limit=200"),
        db("studio_settings?select=setting_key,setting_value")
      ]);
      if (!ordersResponse.ok||!settingsResponse.ok) throw new Error("Database read failed");
      const [orders,rows]=await Promise.all([ordersResponse.json(),settingsResponse.json()]);
      const settings={}; for(const row of rows) settings[row.setting_key]=row.setting_value;
      return res.status(200).json({ok:true,orders,settings});
    } catch {
      return res.status(502).json({ok:false,message:resource
        ?"Could not load Website Content. The rest of the dashboard is unaffected."
        :"Could not load dashboard data."});
    }
  }
  if (req.method==="PATCH") {
    let body=req.body;
    if(typeof body==="string"){try{body=JSON.parse(body)}catch{return res.status(400).json({ok:false,message:"Invalid JSON."})}}
    if(!body||typeof body!=="object") return res.status(400).json({ok:false,message:"Invalid request."});
    try {
      if(body.kind==="archive") {
        const rawId=String(body.requestId||"").trim();
        const legacy=/^PV-\d{8}-[A-F0-9]{6,24}$/i.test(rawId);
        const id=legacy?rawId.toUpperCase():rawId;
        const readable=/^\d{6} - [\p{L}\p{N} '&.]{1,80} - [\p{L}\p{N} '&.]{1,80}(?: - \d{2,4})?$/u.test(id);
        if((!legacy&&!readable)||typeof body.archived!=="boolean")return res.status(400).json({ok:false,message:"Invalid archive request."});
        const response=await db("commission_requests?request_id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({is_archived:body.archived})});
        if(!response.ok)throw new Error("Archive update failed");
        const rows=await response.json();if(!rows.length)return res.status(404).json({ok:false,message:"Order not found."});
        return res.status(200).json({ok:true,order:rows[0]});
      }
      if(body.kind==="delete-order") {
        const rawId=String(body.requestId||"").trim();
        const legacy=/^PV-\d{8}-[A-F0-9]{6,24}$/i.test(rawId);
        const id=legacy?rawId.toUpperCase():rawId;
        const readable=/^\d{6} - [\p{L}\p{N} '&.]{1,80} - [\p{L}\p{N} '&.]{1,80}(?: - \d{2,4})?$/u.test(id);
        if((!legacy&&!readable)||body.confirm!==true)return res.status(400).json({ok:false,message:"Invalid delete request."});
        const response=await db("commission_requests?request_id=eq."+encodeURIComponent(id),{method:"DELETE",headers:{Prefer:"return=representation"}});
        if(!response.ok)throw new Error("Delete failed");
        const rows=await response.json();if(!rows.length)return res.status(404).json({ok:false,message:"Order not found."});
        return res.status(200).json({ok:true,deleted:id});
      }
      if(body.kind==="order") {
        const rawId=String(body.requestId||"").trim();
        const id=/^PV-\\d{8}-[A-F0-9]{6,24}$/i.test(rawId)?rawId.toUpperCase():rawId;
        const patch={};
        if(body.status!==undefined){if(!STATUSES.includes(body.status))return res.status(400).json({ok:false,message:"Invalid status."});patch.status=body.status;patch.status_note=STATUS_NOTES[body.status];}
        if(body.payment_status!==undefined){const paymentStatus=String(body.payment_status??"").trim();if(!PAYMENT_STATUSES.includes(paymentStatus))return res.status(400).json({ok:false,message:"Invalid payment status."});patch.payment_status=paymentStatus;}
        for(const field of ["preview_url","delivery_url","quoted_price","quotation_note","admin_note"]) {
          if(body[field]!==undefined) {
            const value=String(body[field]??"").trim();
            if(value.length>1600)return res.status(400).json({ok:false,message:"A field is too long."});
            if(["preview_url","delivery_url"].includes(field) && value && !/^https:\/\//i.test(value))return res.status(400).json({ok:false,message:"Links must use HTTPS."});
            if(field==="quoted_price" && value && !/^[0-9.,\sA-Za-zRp$+-]{1,40}$/.test(value))return res.status(400).json({ok:false,message:"Invalid quoted price."});
            patch[field]=value;
          }
        }
        if(body.production_updates!==undefined){const lines=String(body.production_updates??"").split(/\r?\n/).map(value=>value.trim()).filter(Boolean);if(lines.length>20||lines.some(value=>value.length>220))return res.status(400).json({ok:false,message:"Use up to 20 progress updates, each no longer than 220 characters."});patch.production_updates=lines.map(text=>({text,at:new Date().toISOString()}));}
        if(!id||!Object.keys(patch).length)return res.status(400).json({ok:false,message:"No order changes supplied."});
        const response=await db("commission_requests?request_id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch)});
        if(!response.ok)throw new Error("Update failed");
        const rows=await response.json(); if(!rows.length)return res.status(404).json({ok:false,message:"Order not found."});
        return res.status(200).json({ok:true,order:rows[0]});
      }
      if(body.kind==="content-save-draft"||body.kind==="content-publish"||body.kind==="content-restore") {
        const page=typeof body.page==="string"?body.page:"";
        if(!REGISTRY.getPage(page))return res.status(400).json({ok:false,message:"Unknown content page."});
        if(body.kind==="content-save-draft") {
          if(!isVersionInt(body.expectedDraftVersion,0))return res.status(400).json({ok:false,message:"Invalid expected draft version."});
          const checked=REGISTRY.validateContent(page,body.content);
          if(!checked.ok)return res.status(400).json({ok:false,message:checked.message});
          return contentRpc(res,"save_content_draft",
            {p_page_key:page,p_content:checked.value,p_expected_draft_version:body.expectedDraftVersion,p_actor:"admin"},
            version=>({draftVersion:version}));
        }
        if(body.kind==="content-publish") {
          if(!isVersionInt(body.expectedDraftVersion,1)||!isVersionInt(body.expectedBaseVersion,0))
            return res.status(400).json({ok:false,message:"Invalid expected draft or base version."});
          return contentRpc(res,"publish_content_page",
            {p_page_key:page,p_expected_draft_version:body.expectedDraftVersion,p_expected_base_version:body.expectedBaseVersion,p_actor:"admin"},
            version=>({versionNumber:version}));
        }
        if(!isVersionInt(body.versionNumber,1)||!isVersionInt(body.expectedDraftVersion,0))
          return res.status(400).json({ok:false,message:"Invalid version number or expected draft version."});
        return contentRpc(res,"restore_content_version",
          {p_page_key:page,p_version_number:body.versionNumber,p_expected_draft_version:body.expectedDraftVersion,p_actor:"admin"},
          version=>({draftVersion:version}));
      }
      if(body.kind==="setting") {
        if(!KEYS.includes(body.key))return res.status(400).json({ok:false,message:"Unknown setting."});
        const value=body.value;
        if(body.key==="commission_status"){
          const item=value||{};
          const allowed=["Open","Limited slots","Waitlist","Closed"];
          if(!allowed.includes(String(item.status||"")))return res.status(400).json({ok:false,message:"Choose a valid commission status."});
          if(String(item.batch||"").length>60||String(item.slots||"").length>80)return res.status(400).json({ok:false,message:"Commission status details are too long."});
        }
        if(body.key==="site_identity"){
          return res.status(409).json({ok:false,message:"Site identity is now edited in Website Content. Reload the dashboard and use Website Content instead."});
        }
        if(body.key==="studio_links"){
          if(!value||typeof value!=="object"||Array.isArray(value))return res.status(400).json({ok:false,message:"Studio links must be an object."});
          const linkFields=["discord","portfolio","youtube","vgen","twitter"];
          for(const [name,item] of Object.entries(value)){
            if(name==="custom_links")continue;
            if(name==="email"){
              if(item===undefined||item===null||item==="")continue;
              if(typeof item!=="string"||item.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))return res.status(400).json({ok:false,message:"Enter a valid contact email address."});
            }else if(linkFields.includes(name)){
              if(item===undefined||item===null||item==="")continue;
              let parsed;try{parsed=new URL(item)}catch{return res.status(400).json({ok:false,message:"Studio links must use HTTPS URLs."})}
              if(typeof item!=="string"||parsed.protocol!=="https:"||item.length>1000)return res.status(400).json({ok:false,message:"Studio links must use HTTPS URLs."});
            }else return res.status(400).json({ok:false,message:"Unknown studio link field."});
          }
          const custom=value.custom_links===undefined?[]:value.custom_links;
          if(!Array.isArray(custom)||custom.length>12)return res.status(400).json({ok:false,message:"Add up to 12 custom links."});
          for(const item of custom){
            if(!item||typeof item!=="object"||Array.isArray(item))return res.status(400).json({ok:false,message:"Each custom link needs a label and an HTTPS URL."});
            for(const name of Object.keys(item))if(name!=="label"&&name!=="url")return res.status(400).json({ok:false,message:"Unknown custom link field."});
            const label=typeof item.label==="string"?item.label.trim():"";
            let parsed;try{parsed=new URL(item.url)}catch{return res.status(400).json({ok:false,message:"Custom links must use HTTPS URLs."})}
            if(!label||label.length>40||typeof item.url!=="string"||parsed.protocol!=="https:"||item.url.length>1000)return res.status(400).json({ok:false,message:"Each custom link needs a label up to 40 characters and an HTTPS URL."});
          }
        }

        if(body.key==="featured_portfolio" && Array.isArray(value)){
          const allowedHosts=["youtube.com","www.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com","youtu.be","vimeo.com","www.vimeo.com","player.vimeo.com"];
          if(value.length>50)return res.status(400).json({ok:false,message:"Featured Portfolio can contain up to 50 works."});
          const ids=new Set();
          for(const item of value){
            const id=String(item&&item.id||"").trim(),title=String(item&&item.title||"").trim(),category=String(item&&item.category||"").trim();
            if(!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(id)||ids.has(id)||!title||title.length>100||!category)return res.status(400).json({ok:false,message:"Each featured work needs a unique ID, title, and category."});
            ids.add(id);
            if(String(item.description||"").length>400)return res.status(400).json({ok:false,message:"Featured work descriptions must be 400 characters or fewer."});
            if(item.image){let image;try{image=new URL(String(item.image))}catch{return res.status(400).json({ok:false,message:"Enter a valid HTTPS cover image URL."})}if(image.protocol!=="https:")return res.status(400).json({ok:false,message:"Cover image URLs must use HTTPS."});}
            if(item.video_url){let video;try{video=new URL(String(item.video_url))}catch{return res.status(400).json({ok:false,message:"Enter a valid YouTube or Vimeo preview URL."})}if(video.protocol!=="https:"||!allowedHosts.includes(video.hostname.toLowerCase()))return res.status(400).json({ok:false,message:"Featured video previews must use HTTPS YouTube or Vimeo URLs."});}
            if(item.audio_url){let audio;try{audio=new URL(String(item.audio_url))}catch{return res.status(400).json({ok:false,message:"Enter a valid direct audio preview URL."})}if(audio.protocol!=="https:")return res.status(400).json({ok:false,message:"Audio preview URLs must use HTTPS."});}
            if(item.creator&&!/^[a-z0-9][a-z0-9_-]{1,49}$/.test(String(item.creator)))return res.status(400).json({ok:false,message:"Choose a valid producer credit."});
          }
        }
        if(body.key==="portfolio_videos" && Array.isArray(value)){
          const allowed=["youtube.com","www.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com","youtu.be","vimeo.com","www.vimeo.com","player.vimeo.com"];
          
          for(const item of value){
            const urls=Array.isArray(item.videos)?item.videos:(item.url?[item.url]:[]);
            if(urls.length>30)return res.status(400).json({ok:false,message:"A category can contain up to 30 video previews."});
            for(const rawUrl of urls){let parsed;try{parsed=new URL(String(rawUrl))}catch{return res.status(400).json({ok:false,message:"Enter a valid YouTube or Vimeo URL."})}if(parsed.protocol!=="https:"||!allowed.includes(parsed.hostname.toLowerCase()))return res.status(400).json({ok:false,message:"Portfolio previews must use HTTPS YouTube or Vimeo URLs."});}
            if(item.featured&&!urls.includes(item.featured))return res.status(400).json({ok:false,message:"Featured video must match one of the category preview URLs."});
            if(item.video_assignments!==undefined&&!Array.isArray(item.video_assignments))return res.status(400).json({ok:false,message:"Producer credits must be a list of video assignments."});
            const assignments=Array.isArray(item.video_assignments)?item.video_assignments:[];
            if(assignments.length>30)return res.status(400).json({ok:false,message:"A category can contain up to 30 producer credits."});
            const assignedUrls=new Set();
            for(const assignment of assignments){
              const assignedUrl=String(assignment&&assignment.url||"");
              const creator=String(assignment&&assignment.creator||"");
              if(!urls.includes(assignedUrl))return res.status(400).json({ok:false,message:"Each producer credit must match a video URL in the same category."});
              if(!/^[a-z0-9][a-z0-9_-]{1,49}$/.test(creator))return res.status(400).json({ok:false,message:"Choose a valid producer for each video credit."});
              if(assignedUrls.has(assignedUrl))return res.status(400).json({ok:false,message:"Each video can only be credited once per category."});
              assignedUrls.add(assignedUrl);
            }
          }
        }
        if(body.key==="freebies" && Array.isArray(value)){
          const allowedCategories=["bgm","sound-alerts","stinger"];
          const allowedArtists=["Perivelle Studio","bybi","rei","yoz"];
          if(value.length>100)return res.status(400).json({ok:false,message:"The Freebies library can contain up to 100 releases."});
          const ids=new Set();
          for(const item of value){
            const id=String(item&&item.id||"").trim();
            const title=String(item&&item.title||"").trim();
            const category=String(item&&item.category||"");
            const artist=String(item&&item.artist||"");
            const date=String(item&&item.release_date||"");
            const description=String(item&&item.description||"");
            const downloadUrl=String(item&&item.download_url||"").trim();
            const previewUrl=String(item&&item.preview_url||"").trim();
            const coverUrl=String(item&&item.cover_url||"").trim();
            const usageNote=String(item&&item.usage_note||"");
            if(!id||id.length>120||!/^[a-zA-Z0-9_-]+$/.test(id))return res.status(400).json({ok:false,message:"Each freebie needs a valid unique release ID."});
            if(ids.has(id))return res.status(400).json({ok:false,message:"Each freebie must have a unique release ID."});
            ids.add(id);
            if(!title||title.length>100)return res.status(400).json({ok:false,message:"Each freebie needs a title up to 100 characters."});
            if(!allowedCategories.includes(category))return res.status(400).json({ok:false,message:"Choose BGM, Sound Alerts, or Stinger as the audio type."});
            if(!allowedArtists.includes(artist))return res.status(400).json({ok:false,message:"Choose a valid artist or Perivelle Studio as the credit."});
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(new Date(date+"T00:00:00Z").getTime())||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date)return res.status(400).json({ok:false,message:"Each freebie needs a valid release date."});
            if(description.length>420||usageNote.length>700)return res.status(400).json({ok:false,message:"The description or usage notes are too long."});
            if(typeof item.published!=="boolean")return res.status(400).json({ok:false,message:"Set each release to published or draft."});
            let parsedDownload;try{parsedDownload=new URL(downloadUrl)}catch{return res.status(400).json({ok:false,message:"Enter a direct download file URL."})}
            if(parsedDownload.protocol!=="https:")return res.status(400).json({ok:false,message:"Freebie download links must use HTTPS."});
            for(const [label,rawUrl] of [["preview",previewUrl],["cover",coverUrl]]){
              if(!rawUrl)continue;
              let parsed;try{parsed=new URL(rawUrl)}catch{return res.status(400).json({ok:false,message:"Enter a valid HTTPS "+label+" URL or leave it blank."})}
              if(parsed.protocol!=="https:")return res.status(400).json({ok:false,message:"Freebie "+label+" links must use HTTPS."});
            }
          }
        }
        if(body.key==="audio_player"){
          const audioSettings=value&&typeof value==="object"?value:{};
          const tracks=Array.isArray(audioSettings.tracks)?audioSettings.tracks:[];
          if(tracks.length>12)return res.status(400).json({ok:false,message:"The player supports up to 12 tracks."});
          for(const track of tracks){
            const title=String(track.title||"").trim(),artist=String(track.artist||"").trim(),src=String(track.src||"").trim(),cover=String(track.cover||"").trim();
            if(!title||title.length>80||artist.length>80)return res.status(400).json({ok:false,message:"Each audio track needs a title (up to 80 characters) and an artist name up to 80 characters."});
            let parsed;try{parsed=new URL(src)}catch{return res.status(400).json({ok:false,message:"Enter a valid direct audio file URL for every track."})}
            if(parsed.protocol!=="https:")return res.status(400).json({ok:false,message:"Audio files must use HTTPS URLs."});
            if(cover){let image;try{image=new URL(cover)}catch{return res.status(400).json({ok:false,message:"Enter a valid cover image URL or leave it blank."})}if(image.protocol!=="https:")return res.status(400).json({ok:false,message:"Cover images must use HTTPS URLs."});}
          }
          if(audioSettings.enabled!==undefined&&typeof audioSettings.enabled!=="boolean")return res.status(400).json({ok:false,message:"Player visibility must be enabled or disabled."});
        }
        if(!value||typeof value!=="object")return res.status(400).json({ok:false,message:"Setting value must be an object or array."});
        // Conservative retention (owner decision 2026-12-29): saving a
        // setting only updates the record. Old files are never physically
        // deleted from Storage automatically, so no reference scan is run
        // here. removedStorageFiles/warning stay in the response shape
        // (always 0 / "") for frontend compatibility.
        const payload={setting_key:body.key,setting_value:value};
        const response=await db("studio_settings?on_conflict=setting_key",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=representation"},body:JSON.stringify(payload)});
        if(!response.ok)throw new Error("Setting save failed");
        return res.status(200).json({ok:true,removedStorageFiles:0,warning:""});
      }
      return res.status(400).json({ok:false,message:"Unknown update type."});
    } catch { return res.status(502).json({ok:false,message:"Could not save changes. Check the database schema and try again."}); }
  }
  res.setHeader("Allow","GET, PATCH");
  return res.status(405).json({ok:false,message:"Method not allowed."});
}
