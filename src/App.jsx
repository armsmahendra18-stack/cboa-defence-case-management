import { supabase } from "./supabase";
import { useEffect, useState, useMemo } from "react";

/* ══════════════════════════════════════════════════════════
   CONSTANTS
══════════════════════════════════════════════════════════ */
const STAGES       = ["Charge Received","DR Assigned","Reply Submitted","Inquiry Scheduled","Hearing In Progress","Awaiting Order","Closed"];
const REPLY_STATUS = ["Not Started","Draft Saved","Submitted by DR","Pending RS","Approved"];
const CHARGE_TYPES = ["Misconduct","Negligence","Insubordination","Fraud","Absence without Leave","Violation of Rules","Other"];
const SC = { "Charge Received":"#ef4444","DR Assigned":"#f97316","Reply Submitted":"#eab308","Inquiry Scheduled":"#3b82f6","Hearing In Progress":"#8b5cf6","Awaiting Order":"#ec4899","Closed":"#22c55e" };
const RC = { "Not Started":"#ef4444","Draft Saved":"#f97316","Submitted by DR":"#eab308","Pending RS":"#3b82f6","Approved":"#22c55e" };
const ROLE_META = {
  leadership:{ label:"Leadership",              color:"#b45309", icon:"🏛️" },
  circle:    { label:"Circle Liaison",          color:"#0e7490", icon:"🔵" },
  rs:        { label:"Regional Secretary",      color:"#1d4ed8", icon:"🛡️" },
  dr:        { label:"Defence Representative",  color:"#047857", icon:"⚖️" },
  cso:       { label:"Charge Sheeted Official", color:"#9f1239", icon:"📋" },
};
const DRAFT_TEMPLATES = [
  { id:"t1", label:"Standard First Reply",      body:"I, [Name], serving as [Designation] at [Branch], hereby submit my reply to the charge memo dated [Date].\n\nWith respect to the charges levelled against me, I wish to state that the allegations are baseless and without merit. I have always performed my duties diligently and in accordance with the Bank's rules and regulations.\n\n[State your facts here]\n\nI request that the charges be dropped and a fair hearing be granted.\n\nYours faithfully,\n[Name]\n[Date]" },
  { id:"t2", label:"Denial of Misconduct",      body:"Sub: Reply to Charge Sheet No. [Ref] dated [Date]\n\nI deny all charges levelled against me. The alleged misconduct did not occur as described, and the following evidence supports my position:\n\n1. [Evidence 1]\n2. [Evidence 2]\n\nI request a fair and impartial inquiry.\n\nYours faithfully,\n[Name]" },
  { id:"t3", label:"Mitigating Circumstances",  body:"I acknowledge the charge memo dated [Date] and humbly submit my reply.\n\nWhile I acknowledge the incident, the following extenuating circumstances are relevant:\n\n[Explain circumstances here]\n\nI assure management this will not recur and request leniency in view of my [X] years of unblemished service.\n\nYours faithfully,\n[Name]" },
];
const BLANK = { empName:"",empId:"",designation:"",branch:"",dept:"",memoNo:"",memoDate:"",chargeType:"",inquiryOfficer:"",assignedDR:"",drName:"",stage:"Charge Received",replyStatus:"Not Started",replyDeadline:"",nextHearing:"",description:"",attachments:[],draftReply:"",finalReply:"",officialReply:"",hearings:[],comments:[],replySubmittedDate:"",submittedToMgmt:false,archived:false,region:"",circle:"" };

/* ── helpers ── */
const daysLeft = (d) => { if(!d||d==="-") return null; return Math.ceil((new Date(d) - new Date()) / 86400000); };
const urgColor = (d) => { if(d===null) return "#3d5270"; if(d<0) return "#ef4444"; if(d<=3) return "#ef4444"; if(d<=7) return "#f97316"; return "#22c55e"; };

/* ── DB row → JS object ── */
function formatCase(c) {
  return {
    ...c,
    empName:          c.emp_name        || "",
    empId:            c.emp_id          || "",
    designation:      c.designation     || "",
    branch:           c.branch          || "",
    dept:             c.dept            || "",
    memoNo:           c.memo_no         || "",
    memoDate:         c.memo_date       || "",
    chargeType:       c.charge_type     || "",
    inquiryOfficer:   c.inquiry_officer || "",
    assignedDR:       c.assigned_dr     || "",
    drName:           c.dr_name         || "",
    stage:            c.stage           || "Charge Received",
    replyStatus:      c.reply_status    || "Not Started",
    replyDeadline:    c.reply_deadline  || "",
    nextHearing:      c.next_hearing    || "",
    description:      c.description     || "",
    attachments:      c.attachments     || [],
    draftReply:       c.draft_reply     || "",
    finalReply:       c.final_reply     || "",
    officialReply:    c.official_reply  || "",
    comments:         c.comments        || [],
    hearings:         c.hearings        || [],
    replySubmittedDate: c.reply_submitted_date || "",
    submittedToMgmt:  c.submitted_to_mgmt || false,
    archived:         c.archived        || false,
    region:           c.region          || "",
    circle:           c.circle          || "",
  };
}

/* ── JS object → DB row ── */
function toDBRow(c) {
  return {
    emp_name:            c.empName,
    emp_id:              c.empId,
    designation:         c.designation,
    branch:              c.branch,
    dept:                c.dept,
    memo_no:             c.memoNo,
    memo_date:           c.memoDate       || null,
    charge_type:         c.chargeType,
    inquiry_officer:     c.inquiryOfficer || "",
    assigned_dr:         c.assignedDR,
    dr_name:             c.drName,
    stage:               c.stage,
    reply_status:        c.replyStatus,
    reply_deadline:      c.replyDeadline  || null,
    next_hearing:        c.nextHearing    || null,
    description:         c.description   || "",
    attachments:         c.attachments   || [],
    draft_reply:         c.draftReply    || "",
    final_reply:         c.finalReply    || "",
    official_reply:      c.officialReply || "",
    comments:            c.comments      || [],
    hearings:            c.hearings      || [],
    reply_submitted_date:c.replySubmittedDate || null,
    submitted_to_mgmt:   c.submittedToMgmt || false,
    archived:            c.archived      || false,
    region:              c.region        || "",
    circle:              c.circle        || "",
  };
}

/* ── Badge component ── */
function Bdg({ text, color }) {
  return (
    <span style={{ background:`${color}18`, color, border:`1px solid ${color}30`, borderRadius:20, padding:"3px 10px", fontSize:10, fontWeight:700, whiteSpace:"nowrap" }}>
      {text}
    </span>
  );
}

/* ══════════════════════════════════════════════════════════
   SHARED STYLE TOKENS
══════════════════════════════════════════════════════════ */
const G = {
  app:    { fontFamily:"'DM Sans',sans-serif", background:"#05080f", minHeight:"100vh", color:"#dde3f0" },
  hdr:    { background:"#0a0e1a", borderBottom:"1px solid #131d30", padding:"0 16px", position:"sticky", top:0, zIndex:100 },
  hdrIn:  { maxWidth:1100, margin:"0 auto", display:"flex", alignItems:"center", justifyContent:"space-between", height:52, gap:12 },
  lBox:   { width:32, height:32, background:"linear-gradient(135deg,#1d4ed8,#7c3aed)", borderRadius:8, display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, flexShrink:0 },
  lTxt:   { fontSize:13, fontWeight:800, color:"#fff" },
  lSub:   { fontSize:9, color:"#2d3f58", display:"block", letterSpacing:1.2, textTransform:"uppercase" },
  main:   { maxWidth:1100, margin:"0 auto", padding:"18px 16px" },
  card:   { background:"#0a0e1a", border:"1px solid #131d30", borderRadius:12, overflow:"hidden", marginBottom:14 },
  cHead:  { padding:"11px 16px", borderBottom:"1px solid #0d1420", display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:8 },
  cTitle: { fontSize:11, fontWeight:700, color:"#4b6180", textTransform:"uppercase", letterSpacing:1 },
  tr:     { padding:"12px 16px", borderBottom:"1px solid #0a0e1a", cursor:"pointer", display:"flex", alignItems:"center", gap:10 },
  cid:    { fontSize:10, fontWeight:800, color:"#3b82f6", fontFamily:"monospace", minWidth:90 },
  cname:  { fontSize:13, fontWeight:700, color:"#dde3f0" },
  csub:   { fontSize:11, color:"#3d5270" },
  empty:  { padding:32, textAlign:"center", color:"#1e2840", fontSize:13 },
  btn:    (c="#1d4ed8") => ({ background:c, color:"#fff", border:"none", borderRadius:8, padding:"7px 14px", cursor:"pointer", fontSize:11, fontWeight:700, whiteSpace:"nowrap" }),
  outBtn: { background:"transparent", border:"1px solid #1e2840", color:"#6b82a8", borderRadius:8, padding:"7px 12px", cursor:"pointer", fontSize:11, fontWeight:600 },
  redBtn: { background:"#9f123918", border:"1px solid #9f123944", color:"#fca5a5", borderRadius:8, padding:"7px 12px", cursor:"pointer", fontSize:11 },
  overlay:{ position:"fixed", inset:0, background:"#000000b0", zIndex:200, display:"flex", alignItems:"flex-start", justifyContent:"center", padding:"14px", overflowY:"auto" },
  modal:  { background:"#0a0e1a", border:"1px solid #1e2840", borderRadius:16, width:"100%", maxWidth:680, marginTop:14, overflow:"hidden" },
  mHead:  { background:"#070b14", padding:"18px 22px", borderBottom:"1px solid #131d30" },
  mBody:  { padding:"18px 22px", maxHeight:"62vh", overflowY:"auto" },
  mFoot:  { padding:"12px 22px", borderTop:"1px solid #131d30", display:"flex", gap:9, justifyContent:"flex-end", flexWrap:"wrap" },
  fg:     { display:"grid", gridTemplateColumns:"1fr 1fr", gap:11 },
  fgrp:   { display:"flex", flexDirection:"column", gap:4 },
  lbl:    { fontSize:10, color:"#4b6180", fontWeight:700, textTransform:"uppercase", letterSpacing:.9 },
  inp:    { background:"#05080f", border:"1px solid #1e2840", borderRadius:8, color:"#dde3f0", padding:"9px 12px", fontSize:12, fontFamily:"'DM Sans',sans-serif", outline:"none" },
  ta:     { background:"#05080f", border:"1px solid #1e2840", borderRadius:8, color:"#dde3f0", padding:"9px 12px", fontSize:12, fontFamily:"'DM Sans',sans-serif", outline:"none", resize:"vertical" },
  tabs:   { display:"flex", borderBottom:"1px solid #131d30", overflowX:"auto" },
  tab:    (a) => ({ background:"transparent", color:a?"#3b82f6":"#3d5270", border:"none", borderBottom:a?"2px solid #3b82f6":"2px solid transparent", padding:"9px 13px", cursor:"pointer", fontSize:11, fontWeight:700, textTransform:"uppercase", letterSpacing:.5, whiteSpace:"nowrap" }),
  dlbl:   { fontSize:10, color:"#3d5270", fontWeight:700, textTransform:"uppercase", letterSpacing:.9, marginBottom:4 },
  dval:   { fontSize:13, color:"#dde3f0", marginBottom:12 },
  cm:     { background:"#05080f", borderLeft:"3px solid #1e2840", borderRadius:"0 8px 8px 0", padding:"9px 12px", marginBottom:7 },
  navBtn: (a) => ({ background:a?"#1d4ed8":"transparent", color:a?"#fff":"#4b6180", border:"none", borderRadius:7, padding:"6px 12px", cursor:"pointer", fontSize:11, fontWeight:700, whiteSpace:"nowrap" }),
};

/* ══════════════════════════════════════════════════════════
   SUPABASE SAVE HELPER (shared by all roles)
══════════════════════════════════════════════════════════ */
async function saveToSupabase(updatedCase, fetchCases) {
  const { error } = await supabase
    .from("cases")
    .update(toDBRow(updatedCase))
    .eq("id", updatedCase.id);

  if (error) {
    console.error("Supabase update error:", error);
    alert("❌ Error saving. Please try again.\n" + error.message);
    return false;
  }
  if (fetchCases) await fetchCases();
  return true;
}

/* ══════════════════════════════════════════════════════════
   CASE DETAIL MODAL  (shared across all roles)
══════════════════════════════════════════════════════════ */
function CaseModal({ c, user, onClose, onSave, saving }) {
  const [tab,       setTab]       = useState("details");
  const [comment,   setCmt]       = useState("");
  const [draft,     setDraft]     = useState(c.draftReply    || "");
  const [finalR,    setFinalR]    = useState(c.finalReply    || "");
  const [officialR, setOfficialR] = useState(c.officialReply || "");
  const [tmpl,      setTmpl]      = useState("");
  const [newH,      setNewH]      = useState({ date:"", outcome:"", reason:"" });
  const [showHF,    setShowHF]    = useState(false);
  const [notifyT,   setNotifyT]   = useState({ dr:true, cso:false, rs:false });
  const [notifyMsg, setNMsg]      = useState(
    `Case Update: ${c.id}\nEmployee: ${c.empName}\nStage: ${c.stage}\nNext Hearing: ${c.nextHearing||"—"}\nReply Deadline: ${c.replyDeadline||"—"}\n\nPlease take necessary action.`
  );

  const isRS     = user.role === "rs";
  const isDR     = user.role === "dr" && user.empId === c.assignedDR;
  const isCSO    = user.role === "cso";
  const isViewer = ["leadership","circle"].includes(user.role) || (user.role === "dr" && user.empId !== c.assignedDR);
  const canEditStage = isRS || isDR;
  const stIdx    = STAGES.indexOf(c.stage);
  const dl       = daysLeft(c.replyDeadline);
  const hl       = daysLeft(c.nextHearing);

  function save(upd) { onSave({ ...c, ...upd }); }

  function postComment() {
    if (!comment.trim()) return;
    const cm = { author:user.name, role:user.title, text:comment.trim(), date:new Date().toISOString().split("T")[0] };
    save({ comments:[...(c.comments||[]), cm] });
    setCmt("");
  }

  function addHearing() {
    if (!newH.date) return;
    save({ hearings:[...(c.hearings||[]), {...newH}], nextHearing:newH.date });
    setNewH({ date:"", outcome:"", reason:"" });
    setShowHF(false);
  }

  function submitDraft() {
    save({ draftReply:draft, replyStatus:"Pending RS", replySubmittedDate:new Date().toISOString().split("T")[0] });
  }

  function approveReply() {
    save({ finalReply:finalR||draft, replyStatus:"Approved", stage:"Awaiting Order" });
  }

  const TABS = isCSO
    ? ["Details","My Reply"]
    : isViewer
    ? ["Details","Comments"]
    : ["Details","Hearings","Reply","Comments","Notify"];

  return (
    <div style={G.overlay} onClick={onClose}>
      <div style={G.modal} onClick={e => e.stopPropagation()}>

        {/* ── HEAD ── */}
        <div style={G.mHead}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:10 }}>
            <div>
              <div style={{ fontSize:10, color:"#3b82f6", fontFamily:"monospace", fontWeight:800, marginBottom:2 }}>{c.id} · {c.memoNo}</div>
              <div style={{ fontSize:17, fontWeight:900, color:"#fff" }}>{c.empName}</div>
              <div style={{ fontSize:11, color:"#3d5270", marginTop:2 }}>{c.empId} · {c.designation} · {c.branch}</div>
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:4, alignItems:"flex-end" }}>
              <Bdg text={c.stage} color={SC[c.stage]}/>
              {!isCSO && <Bdg text={c.replyStatus} color={RC[c.replyStatus]}/>}
            </div>
          </div>
          {/* Stage progress bar */}
          <div style={{ display:"flex", gap:3, marginTop:12 }}>
            {STAGES.map((s,i) => (
              <div key={s} title={s}
                style={{ flex:1, height:4, borderRadius:2, background:i<=stIdx?SC[s]:"#1e2840", cursor:canEditStage?"pointer":"default" }}
                onClick={() => canEditStage && save({ stage:s })}
              />
            ))}
          </div>
          {canEditStage && <div style={{ fontSize:9, color:"#2d3f58", marginTop:4 }}>Tap coloured bar to update stage</div>}
          {saving && <div style={{ fontSize:10, color:"#3b82f6", marginTop:4 }}>⏳ Saving...</div>}
        </div>

        {/* ── TABS ── */}
        <div style={G.tabs}>
          {TABS.map(t => (
            <button key={t} style={G.tab(tab===t.toLowerCase().replace(" ",""))} onClick={() => setTab(t.toLowerCase().replace(" ",""))}>
              {t}
            </button>
          ))}
        </div>

        <div style={G.mBody}>

          {/* ── DETAILS TAB ── */}
          {tab==="details" && (
            <div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:0 }}>
                {[
                  ["Charge Type",     c.chargeType],
                  ["Inquiry Officer", c.inquiryOfficer||"—"],
                  ["Assigned DR",     c.drName],
                  ["Memo No.",        c.memoNo],
                  ["Reply Deadline",  `${c.replyDeadline||"—"}${dl!==null?` (${dl<0?"OVERDUE":dl+"d left"})`:""}`],
                  ["Next Hearing",    `${c.nextHearing||"—"}${hl!==null&&hl>=0?` (${hl+"d"})`:""}`],
                  ["Reply Submitted", c.replySubmittedDate||"—"],
                  ["Submitted to Mgmt", c.submittedToMgmt?"✅ Yes":"Not yet"],
                ].map(([l,v]) => (
                  <div key={l} style={{ padding:"8px 0", borderBottom:"1px solid #0d1420" }}>
                    <div style={G.dlbl}>{l}</div>
                    <div style={{ fontSize:12, color: l.includes("Deadline")&&dl!==null&&dl<0?"#ef4444": l.includes("Hearing")&&hl!==null&&hl<=7?"#f97316":"#dde3f0" }}>{v}</div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop:12 }}>
                <div style={G.dlbl}>Description of Charges</div>
                <div style={{ fontSize:12, color:"#8fa3be", lineHeight:1.7 }}>{c.description}</div>
              </div>

              <div style={{ marginTop:12 }}>
                <div style={G.dlbl}>Attachments ({(c.attachments||[]).length})</div>
                {(c.attachments||[]).length===0
                  ? <div style={{ fontSize:11, color:"#1e2840" }}>None attached</div>
                  : (c.attachments||[]).map(a => <div key={a} style={{ fontSize:12, color:"#6b82a8", padding:"4px 0" }}>📎 {a}</div>)
                }
              </div>

              {/* RS actions */}
              {isRS && (
                <div style={{ display:"flex", gap:8, marginTop:16, flexWrap:"wrap" }}>
                  {c.replyStatus==="Pending RS" && (
                    <button style={G.btn("#047857")} onClick={approveReply}>✅ Approve Reply</button>
                  )}
                  {!c.submittedToMgmt && c.replyStatus==="Approved" && (
                    <button style={G.btn("#047857")} onClick={() => save({ submittedToMgmt:true })}>📤 Mark Submitted to Mgmt</button>
                  )}
                  {c.submittedToMgmt && (
                    <span style={{ fontSize:11, color:"#22c55e", alignSelf:"center" }}>✅ Submitted to Management</span>
                  )}
                  <button style={G.outBtn} onClick={() => save({ archived:true, stage:c.stage })}>📦 Archive Case</button>
                </div>
              )}
            </div>
          )}

          {/* ── HEARINGS TAB (RS only) ── */}
          {tab==="hearings" && (
            <div>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
                <div style={G.dlbl}>Hearing Log ({(c.hearings||[]).length})</div>
                {isRS && <button style={G.btn()} onClick={() => setShowHF(v => !v)}>+ Add Date</button>}
              </div>

              {showHF && isRS && (
                <div style={{ background:"#05080f", border:"1px solid #1e2840", borderRadius:10, padding:14, marginBottom:12 }}>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:10 }}>
                    <div style={G.fgrp}>
                      <label style={G.lbl}>Date</label>
                      <input style={G.inp} type="date" value={newH.date} onChange={e => setNewH(h => ({...h, date:e.target.value}))}/>
                    </div>
                    <div style={G.fgrp}>
                      <label style={G.lbl}>Outcome</label>
                      <input style={G.inp} placeholder="e.g. Adjourned, Completed" value={newH.outcome} onChange={e => setNewH(h => ({...h, outcome:e.target.value}))}/>
                    </div>
                    <div style={{ ...G.fgrp, gridColumn:"1/-1" }}>
                      <label style={G.lbl}>Reason / Notes</label>
                      <input style={G.inp} placeholder="Reason for postponement, if any" value={newH.reason} onChange={e => setNewH(h => ({...h, reason:e.target.value}))}/>
                    </div>
                  </div>
                  <button style={G.btn()} onClick={addHearing}>Save Hearing Date</button>
                </div>
              )}

              {(c.hearings||[]).length===0
                ? <div style={G.empty}>No hearing dates recorded yet.</div>
                : [...(c.hearings||[])].reverse().map((h,i) => (
                  <div key={i} style={{ background:"#05080f", border:"1px solid #131d30", borderRadius:8, padding:"10px 12px", marginBottom:6 }}>
                    <div style={{ display:"flex", justifyContent:"space-between" }}>
                      <span style={{ fontWeight:700, color:"#dde3f0", fontSize:13 }}>{h.date}</span>
                      <span style={{ color:"#6b82a8", fontSize:12 }}>{h.outcome}</span>
                    </div>
                    {h.reason && <div style={{ fontSize:11, color:"#3d5270", marginTop:3 }}>Note: {h.reason}</div>}
                  </div>
                ))
              }
            </div>
          )}

          {/* ── REPLY TAB ── */}
          {tab==="reply" && (
            <div>
              {/* CSO's first-level reply — visible to DR and RS */}
              <div style={{ marginBottom:16 }}>
                <div style={G.dlbl}>First-Level Reply from CSO ({c.empName})</div>
                <div style={{ background:"#05080f", borderRadius:8, padding:12, fontSize:12, color:"#8fa3be", whiteSpace:"pre-wrap", minHeight:48, marginTop:4 }}>
                  {c.officialReply || <span style={{ color:"#1e2840" }}>Not submitted yet by the official.</span>}
                </div>
              </div>

              {/* DR — draft & submit */}
              {isDR && (
                <>
                  <div style={{ ...G.fgrp, marginBottom:12 }}>
                    <label style={G.lbl}>Load Template</label>
                    <select style={{ ...G.inp, marginTop:4 }} value={tmpl} onChange={e => {
                      setTmpl(e.target.value);
                      const t = DRAFT_TEMPLATES.find(d => d.id===e.target.value);
                      if (t) setDraft(t.body);
                    }}>
                      <option value="">— Select a reply template —</option>
                      {DRAFT_TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </div>
                  <div style={G.fgrp}>
                    <label style={G.lbl}>Your Draft Reply</label>
                    <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:130, marginTop:4 }}
                      value={draft} onChange={e => setDraft(e.target.value)}
                      placeholder="Write your reply here, or load a template above..."
                    />
                  </div>
                  <div style={{ display:"flex", gap:8, marginTop:10, flexWrap:"wrap" }}>
                    <button style={G.btn()} onClick={() => save({ draftReply:draft, replyStatus:"Draft Saved" })}>💾 Save Draft</button>
                    {c.replyStatus !== "Approved" && (
                      <button style={G.btn("#047857")} onClick={submitDraft}>📤 Submit to RS for Approval</button>
                    )}
                  </div>
                  {c.replyStatus==="Approved" && (
                    <div style={{ fontSize:11, color:"#22c55e", marginTop:10 }}>✅ Reply has been approved by RS. No further changes needed.</div>
                  )}

                  {/* RS corrections visible to DR */}
                  {(c.comments||[]).filter(cm => cm.role?.includes("RS")).length > 0 && (
                    <div style={{ marginTop:16 }}>
                      <div style={G.dlbl}>Corrections from Regional Secretary</div>
                      {(c.comments||[]).filter(cm => cm.role?.includes("RS")).map((cm,i) => (
                        <div key={i} style={{ ...G.cm, borderLeftColor:"#1d4ed8" }}>
                          <div style={{ fontSize:11, fontWeight:700, color:"#3b82f6" }}>{cm.author} <span style={{ opacity:.5, fontWeight:400 }}>· {cm.date}</span></div>
                          <div style={{ fontSize:12, color:"#8fa3be", marginTop:2 }}>{cm.text}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* RS — review, correct, approve */}
              {isRS && (
                <>
                  <div style={{ marginBottom:14 }}>
                    <div style={G.dlbl}>DR's Submitted Draft</div>
                    <div style={{ background:"#05080f", borderRadius:8, padding:12, fontSize:12, color:"#8fa3be", whiteSpace:"pre-wrap", minHeight:60, marginTop:4 }}>
                      {c.draftReply || <span style={{ color:"#1e2840" }}>DR has not submitted reply yet.</span>}
                    </div>
                  </div>

                  <div style={{ marginBottom:14 }}>
                    <div style={G.dlbl}>Your Corrections / Remarks (visible to DR)</div>
                    <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:80, marginTop:4 }}
                      placeholder="Type corrections or suggestions for the DR to incorporate..."
                      value={comment} onChange={e => setCmt(e.target.value)}
                    />
                    <button style={{ ...G.btn(), marginTop:8 }} onClick={postComment}>💬 Send Correction to DR</button>
                  </div>

                  {c.replyStatus==="Pending RS" && (
                    <>
                      <div style={{ ...G.fgrp, marginBottom:10 }}>
                        <label style={G.lbl}>Final Reply (edit if needed before approving)</label>
                        <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:110, marginTop:4 }}
                          value={finalR || c.draftReply} onChange={e => setFinalR(e.target.value)}
                        />
                      </div>
                      <button style={G.btn("#047857")} onClick={approveReply}>✅ Approve as Final Reply</button>
                    </>
                  )}

                  {c.replyStatus==="Approved" && (
                    <div style={{ marginTop:8 }}>
                      <div style={{ fontSize:11, color:"#22c55e", marginBottom:6 }}>✅ Final reply approved.</div>
                      <div style={{ background:"#05080f", borderRadius:8, padding:12, fontSize:12, color:"#dde3f0", whiteSpace:"pre-wrap" }}>{c.finalReply}</div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── MY REPLY TAB (CSO only) ── */}
          {tab==="myreply" && (
            <div>
              <div style={{ marginBottom:14 }}>
                <div style={{ fontSize:12, color:"#8fa3be", lineHeight:1.7, marginBottom:12 }}>{c.description}</div>
                <div style={{ display:"flex", gap:10, flexWrap:"wrap", marginBottom:14 }}>
                  <div style={{ background:"#05080f", border:"1px solid #1e2840", borderRadius:8, padding:"8px 12px", flex:1 }}>
                    <div style={{ fontSize:10, color:"#3d5270" }}>Reply Deadline</div>
                    <div style={{ fontSize:13, fontWeight:700, color:urgColor(dl) }}>{c.replyDeadline||"—"}{dl!==null?` (${dl<0?"OVERDUE":dl+"d left"})`:""}</div>
                  </div>
                  <div style={{ background:"#05080f", border:"1px solid #1e2840", borderRadius:8, padding:"8px 12px", flex:1 }}>
                    <div style={{ fontSize:10, color:"#3d5270" }}>Your Defence Representative</div>
                    <div style={{ fontSize:13, fontWeight:700, color:"#dde3f0" }}>{c.drName}</div>
                  </div>
                </div>
              </div>
              <div style={G.fgrp}>
                <label style={G.lbl}>Your First-Level Reply to the Charge Memo</label>
                <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:140, marginTop:4 }}
                  value={officialR} onChange={e => setOfficialR(e.target.value)}
                  placeholder="Submit your first-level reply here. This will be shared with your DR and the Regional Secretary."
                />
              </div>
              <button style={{ ...G.btn("#047857"), marginTop:10 }} onClick={() => save({ officialReply:officialR })}>
                📤 Submit My Reply
              </button>
              {c.officialReply && (
                <div style={{ marginTop:14 }}>
                  <div style={G.dlbl}>Your Previously Submitted Reply</div>
                  <div style={{ background:"#05080f", borderRadius:8, padding:12, fontSize:12, color:"#8fa3be", whiteSpace:"pre-wrap", marginTop:4 }}>{c.officialReply}</div>
                </div>
              )}
            </div>
          )}

          {/* ── COMMENTS TAB ── */}
          {tab==="comments" && (
            <div>
              <div style={G.dlbl}>Comments & Opinions ({(c.comments||[]).length})</div>
              <div style={{ marginTop:8, marginBottom:14 }}>
                {(c.comments||[]).length===0
                  ? <div style={G.empty}>No comments yet. Be the first to add one.</div>
                  : (c.comments||[]).map((cm,i) => (
                    <div key={i} style={{ ...G.cm, borderLeftColor: cm.role?.includes("RS")?"#1d4ed8": cm.role?.includes("DR")?"#047857":"#7c3aed" }}>
                      <div style={{ fontSize:11, fontWeight:700, color: cm.role?.includes("RS")?"#3b82f6": cm.role?.includes("DR")?"#4ade80":"#a78bfa" }}>
                        {cm.author} <span style={{ opacity:.5, fontWeight:400 }}>· {cm.role}</span>
                      </div>
                      <div style={{ fontSize:12, color:"#8fa3be", marginTop:2 }}>{cm.text}</div>
                      <div style={{ fontSize:10, color:"#1e2840", marginTop:2 }}>{cm.date}</div>
                    </div>
                  ))
                }
              </div>
              {!isCSO && (
                <>
                  <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:72 }}
                    placeholder="Add your comment or opinion on this case..."
                    value={comment} onChange={e => setCmt(e.target.value)}
                  />
                  <button style={{ ...G.btn(), marginTop:8 }} onClick={postComment}>💬 Post Comment</button>
                </>
              )}
            </div>
          )}

          {/* ── NOTIFY TAB (RS only) ── */}
          {tab==="notify" && isRS && (
            <div>
              <div style={G.dlbl}>Send Email Notification</div>
              <div style={{ fontSize:11, color:"#3d5270", marginBottom:14 }}>Select who should receive this notification.</div>
              <div style={{ marginBottom:14 }}>
                {[["dr","DR — "+c.drName], ["cso","CSO — "+c.empName], ["rs","Regional Secretary"]].map(([k,l]) => (
                  <label key={k} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 0", borderBottom:"1px solid #0d1420", cursor:"pointer" }}>
                    <input type="checkbox" checked={notifyT[k]} onChange={e => setNotifyT(t => ({...t,[k]:e.target.checked}))} style={{ width:16, height:16, accentColor:"#3b82f6" }}/>
                    <span style={{ fontSize:13, color:"#dde3f0" }}>{l}</span>
                  </label>
                ))}
              </div>
              <div style={G.fgrp}>
                <label style={G.lbl}>Message</label>
                <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:100, marginTop:4 }}
                  value={notifyMsg} onChange={e => setNMsg(e.target.value)}
                />
              </div>
              <div style={{ fontSize:10, color:"#2d3f58", marginTop:6, marginBottom:12 }}>
                Emails will be sent via Brevo in the live version. Connect your Brevo API key in the backend to activate.
              </div>
              <button style={G.btn()} onClick={() => alert("✅ Notification queued!\n(Wire up Brevo API key in backend to send real emails)")}>
                📧 Send Notification
              </button>
            </div>
          )}

        </div>
        <div style={G.mFoot}>
          <button style={G.outBtn} onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   CASE REGISTRATION / EDIT FORM  (RS only)
══════════════════════════════════════════════════════════ */
function CaseForm({ form, setForm, users, editMode, onSave, onClose }) {
  const drUsers = (users||[]).filter(u => u.role==="dr");

  return (
    <div style={G.overlay} onClick={onClose}>
      <div style={{ ...G.modal, maxWidth:640 }} onClick={e => e.stopPropagation()}>
        <div style={G.mHead}>
          <div style={{ fontSize:15, fontWeight:800, color:"#fff" }}>{editMode ? "✏️ Edit Case" : "➕ Register New Case"}</div>
        </div>
        <div style={G.mBody}>
          <div style={G.fg}>
            {[
              ["Employee Name",    "empName",        "text",  "Full name",           true ],
              ["Employee ID",      "empId",          "text",  "e.g. EMP1042",        true ],
              ["Designation",      "designation",    "text",  "e.g. Clerk",          false],
              ["Branch",           "branch",         "text",  "Branch name",         false],
              ["Department",       "dept",           "text",  "e.g. Operations",     false],
              ["Charge Memo No.",  "memoNo",         "text",  "HO/DISC/2026/XXX",    true ],
              ["Memo Date",        "memoDate",       "date",  "",                    false],
              ["Reply Deadline",   "replyDeadline",  "date",  "",                    false],
              ["Next Hearing",     "nextHearing",    "date",  "",                    false],
              ["Inquiry Officer",  "inquiryOfficer", "text",  "Officer name",        false],
              ["Region",           "region",         "text",  "e.g. Chennai North",  false],
              ["Circle",           "circle",         "text",  "e.g. Chennai Circle", false],
            ].map(([l,k,t,ph,req]) => (
              <div key={k} style={G.fgrp}>
                <label style={G.lbl}>{l}{req?" *":""}</label>
                <input style={G.inp} type={t} placeholder={ph} value={form[k]||""} onChange={e => setForm(f => ({...f,[k]:e.target.value}))}/>
              </div>
            ))}

            <div style={G.fgrp}>
              <label style={G.lbl}>Charge Type *</label>
              <select style={G.inp} value={form.chargeType} onChange={e => setForm(f => ({...f, chargeType:e.target.value}))}>
                <option value="">Select...</option>
                {CHARGE_TYPES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>

            <div style={G.fgrp}>
              <label style={G.lbl}>Assign DR *</label>
              <select style={G.inp} value={form.assignedDR} onChange={e => {
                const d = drUsers.find(u => u.emp_id===e.target.value);
                setForm(f => ({ ...f, assignedDR:e.target.value, drName:d?.name||"" }));
              }}>
                <option value="">Select DR...</option>
                {drUsers.map(d => <option key={d.emp_id} value={d.emp_id}>{d.name} ({d.emp_id})</option>)}
              </select>
            </div>

            <div style={{ ...G.fgrp, gridColumn:"1/-1" }}>
              <label style={G.lbl}>Description of Charges</label>
              <textarea style={{ ...G.ta, width:"100%", boxSizing:"border-box", minHeight:90 }}
                value={form.description} onChange={e => setForm(f => ({...f, description:e.target.value}))}
                placeholder="Detailed description of the charges levelled..."
              />
            </div>

            <div style={{ ...G.fgrp, gridColumn:"1/-1" }}>
              <label style={G.lbl}>Attachments (filenames, comma separated)</label>
              <input style={G.inp} placeholder="charge_sheet.pdf, evidence.pdf"
                defaultValue={(form.attachments||[]).join(", ")}
                onChange={e => setForm(f => ({...f, attachments:e.target.value ? e.target.value.split(",").map(s=>s.trim()) : []}))}
              />
              <span style={{ fontSize:10, color:"#2d3f58", marginTop:2 }}>File upload support coming in next version</span>
            </div>
          </div>
        </div>
        <div style={G.mFoot}>
          <button style={G.outBtn} onClick={onClose}>Cancel</button>
          <button style={G.btn()} onClick={onSave}>{editMode ? "Save Changes" : "Register Case"}</button>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   RS DASHBOARD
══════════════════════════════════════════════════════════ */
function RSDashboard({ user, cases, fetchCases, users, onLogout }) {
  const [screen,   setScreen]   = useState("dashboard");
  const [selected, setSelected] = useState(null);
  const [saving,   setSaving]   = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form,     setForm]     = useState(BLANK);
  const [editMode, setEditMode] = useState(false);
  const [fs,  setFs]  = useState("All");
  const [fd,  setFd]  = useState("All");
  const [fr,  setFr]  = useState("All");
  const [srch,setSrch]= useState("");

  const active   = useMemo(() => cases.filter(c => !c.archived), [cases]);
  const archived = useMemo(() => cases.filter(c =>  c.archived), [cases]);
  const filtered = useMemo(() => active.filter(c =>
    (fs==="All"||c.stage===fs) &&
    (fd==="All"||c.assignedDR===fd) &&
    (fr==="All"||c.replyStatus===fr) &&
    (!srch || c.empName?.toLowerCase().includes(srch.toLowerCase()) ||
              c.id?.toLowerCase().includes(srch.toLowerCase()) ||
              c.empId?.toLowerCase().includes(srch.toLowerCase()) ||
              c.memoNo?.toLowerCase().includes(srch.toLowerCase()))
  ), [active,fs,fd,fr,srch]);

  const pending = useMemo(() => active.filter(c => c.replyStatus==="Pending RS"), [active]);
  const overdue = useMemo(() => active.filter(c => { const d=daysLeft(c.replyDeadline); return d!==null&&d<0; }), [active]);
  const soon7   = useMemo(() => active.filter(c => { const d=daysLeft(c.nextHearing);   return d!==null&&d>=0&&d<=7; }), [active]);

  const drUsers = useMemo(() => (users||[]).filter(u => u.role==="dr"), [users]);

  async function saveCase(upd) {
    setSaving(true);
    const ok = await saveToSupabase(upd, fetchCases);
    setSaving(false);
    if (ok) setSelected(upd);
  }

  async function submitForm() {
    if (!form.empName||!form.empId||!form.memoNo||!form.assignedDR) return alert("Please fill all required fields.");
    try {
      const year = new Date().getFullYear();
      const { count, error:ce } = await supabase.from("cases").select("*",{count:"exact",head:true});
      if (ce) return alert("❌ Error generating Case ID");
      const caseId = `CBOA-${year}-${String((count||0)+1).padStart(4,"0")}`;

      if (editMode) {
        const ok = await saveToSupabase({ ...form }, fetchCases);
        if (ok) { setShowForm(false); setForm(BLANK); setEditMode(false); }
      } else {
        const { error } = await supabase.from("cases").insert([{ id:caseId, ...toDBRow({...form}) }]);
        if (error) { console.error(error); return alert("❌ Error registering case: "+error.message); }
        alert(`✅ Case registered: ${caseId}`);
        setShowForm(false); setForm(BLANK);
        await fetchCases();
      }
    } catch(e) { console.error(e); alert("❌ Unexpected error"); }
  }

  function exportCSV() {
    const header = "Case ID,Employee,Emp ID,Branch,Charge Type,DR,Stage,Reply Status,Reply Deadline,Next Hearing";
    const rows   = filtered.map(c =>
      `${c.id},"${c.empName}",${c.empId},"${c.branch}","${c.chargeType}","${c.drName}",${c.stage},${c.replyStatus},${c.replyDeadline||""},${c.nextHearing||""}`
    );
    const blob = new Blob([header+"\n"+rows.join("\n")], {type:"text/csv"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `CBOA_Cases_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
  }

  const StatCard = ({n,c,l}) => (
    <div style={{ background:"#0a0e1a", border:`1px solid ${c}22`, borderRadius:12, padding:"14px 16px" }}>
      <div style={{ fontSize:26, fontWeight:900, color:c }}>{n}</div>
      <div style={{ fontSize:10, color:"#2d3f58", marginTop:4, textTransform:"uppercase", letterSpacing:1 }}>{l}</div>
    </div>
  );

  const CRow = ({ c, onOpen }) => {
    const dl = daysLeft(c.replyDeadline);
    return (
      <div style={G.tr} onClick={onOpen}
        onMouseEnter={e => e.currentTarget.style.background="#080c14"}
        onMouseLeave={e => e.currentTarget.style.background="transparent"}>
        <div style={{ minWidth:88 }}>
          <div style={G.cid}>{c.id}</div>
          <div style={{ fontSize:9, color:"#1e2840", fontFamily:"monospace" }}>{c.memoNo}</div>
        </div>
        <div style={{ flex:1 }}>
          <div style={G.cname}>{c.empName} <span style={{ fontSize:10, color:"#3d5270" }}>({c.empId})</span></div>
          <div style={G.csub}>{c.drName} · {c.chargeType} · {c.branch}</div>
        </div>
        {dl!==null && <div style={{ fontSize:11, fontWeight:700, color:urgColor(dl), minWidth:64, textAlign:"right" }}>{dl<0?"OVERDUE":dl+"d"}</div>}
        <div style={{ display:"flex", flexDirection:"column", gap:3, alignItems:"flex-end" }}>
          <Bdg text={c.stage} color={SC[c.stage]}/>
          <Bdg text={c.replyStatus} color={RC[c.replyStatus]}/>
        </div>
      </div>
    );
  };

  return (
    <div style={G.app}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');*{box-sizing:border-box}`}</style>

      {/* HEADER */}
      <div style={G.hdr}>
        <div style={G.hdrIn}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <div style={G.lBox}>⚖️</div>
            <div><div style={G.lTxt}>CBOA Defence</div><span style={G.lSub}>Case Management</span></div>
          </div>
          <div style={{ display:"flex", gap:2, background:"#080c14", border:"1px solid #131d30", borderRadius:10, padding:3 }}>
            {["dashboard","cases","users","archived"].map(v => (
              <button key={v} style={G.navBtn(screen===v)} onClick={() => setScreen(v)}>
                {v==="dashboard"?"Dashboard":v==="cases"?"All Cases":v==="users"?"Users":"Archives"}
              </button>
            ))}
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8, background:"#1d4ed810", border:"1px solid #1d4ed830", borderRadius:20, padding:"5px 12px" }}>
            <span>🛡️</span>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:"#fff" }}>{user.name}</div>
              <div style={{ fontSize:9, color:"#3b82f6" }}>Regional Secretary · {user.region}</div>
            </div>
            <button style={{ background:"none", border:"none", color:"#3d5270", cursor:"pointer", fontSize:11 }} onClick={onLogout}>↩ Logout</button>
          </div>
        </div>
      </div>

      <div style={G.main}>

        {/* DASHBOARD */}
        {screen==="dashboard" && <>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, marginBottom:16 }}>
            <StatCard n={active.length}   c="#3b82f6" l="Total Active"/>
            <StatCard n={pending.length}  c="#eab308" l="Pending Approval"/>
            <StatCard n={overdue.length}  c="#ef4444" l="Overdue"/>
            <StatCard n={soon7.length}    c="#f97316" l="Hearings This Week"/>
          </div>

          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>
            {/* Pending approval */}
            <div style={G.card}>
              <div style={G.cHead}><span style={G.cTitle}>⏳ Awaiting Your Approval ({pending.length})</span></div>
              {pending.length===0
                ? <div style={G.empty}>All clear ✓</div>
                : pending.map(c => (
                  <div key={c.id} style={G.tr} onClick={() => setSelected(c)}
                    onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                    onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                    <div style={{ flex:1 }}><div style={G.cname}>{c.empName}</div><div style={G.csub}>{c.drName}</div></div>
                    <Bdg text="Pending RS" color={RC["Pending RS"]}/>
                  </div>
                ))
              }
            </div>

            {/* Upcoming hearings */}
            <div style={G.card}>
              <div style={G.cHead}><span style={G.cTitle}>📅 Hearings This Week ({soon7.length})</span></div>
              {soon7.length===0
                ? <div style={G.empty}>None scheduled this week ✓</div>
                : soon7.map(c => {
                  const d = daysLeft(c.nextHearing);
                  return (
                    <div key={c.id} style={G.tr} onClick={() => setSelected(c)}
                      onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                      onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                      <div style={{ flex:1 }}><div style={G.cname}>{c.empName}</div><div style={G.csub}>{c.nextHearing}</div></div>
                      <div style={{ fontSize:12, fontWeight:700, color:urgColor(d) }}>{d===0?"Today":d+"d"}</div>
                    </div>
                  );
                })
              }
            </div>

            {/* Overdue */}
            <div style={G.card}>
              <div style={G.cHead}><span style={G.cTitle}>🚨 Overdue Reply Deadlines ({overdue.length})</span></div>
              {overdue.length===0
                ? <div style={G.empty}>No overdue cases ✓</div>
                : overdue.map(c => (
                  <div key={c.id} style={G.tr} onClick={() => setSelected(c)}
                    onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                    onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                    <div style={{ flex:1 }}><div style={G.cname}>{c.empName}</div><div style={G.csub}>{c.chargeType} · {c.drName}</div></div>
                    <div style={{ fontSize:11, fontWeight:700, color:"#ef4444" }}>OVERDUE</div>
                  </div>
                ))
              }
            </div>

            {/* Stage distribution */}
            <div style={G.card}>
              <div style={G.cHead}><span style={G.cTitle}>Stage Distribution</span></div>
              <div style={{ padding:"12px 16px" }}>
                {STAGES.map(s => {
                  const n = active.filter(c => c.stage===s).length;
                  const p = active.length ? (n/active.length)*100 : 0;
                  return (
                    <div key={s} style={{ marginBottom:8 }}>
                      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
                        <span style={{ fontSize:11, color:"#6b82a8" }}>{s}</span>
                        <span style={{ fontSize:11, fontWeight:800, color:SC[s] }}>{n}</span>
                      </div>
                      <div style={{ height:4, background:"#05080f", borderRadius:2 }}>
                        <div style={{ height:"100%", width:`${p}%`, background:SC[s], borderRadius:2 }}/>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>}

        {/* ALL CASES */}
        {screen==="cases" && (
          <div style={G.card}>
            <div style={G.cHead}>
              <span style={G.cTitle}>All Cases ({filtered.length})</span>
              <div style={{ display:"flex", gap:8 }}>
                <button style={G.outBtn} onClick={exportCSV}>⬇️ Export CSV</button>
                <button style={G.btn()} onClick={() => setShowForm(true)}>+ Register Case</button>
              </div>
            </div>
            <div style={{ display:"flex", gap:8, padding:"10px 16px", borderBottom:"1px solid #0a0e1a", flexWrap:"wrap" }}>
              <input style={{ ...G.inp, flex:1, minWidth:140 }} placeholder="🔍 Name, ID, memo no..." value={srch} onChange={e => setSrch(e.target.value)}/>
              <select style={G.inp} value={fs} onChange={e => setFs(e.target.value)}>
                <option value="All">All Stages</option>{STAGES.map(s=><option key={s}>{s}</option>)}
              </select>
              <select style={G.inp} value={fd} onChange={e => setFd(e.target.value)}>
                <option value="All">All DRs</option>
                {drUsers.map(d => <option key={d.emp_id} value={d.emp_id}>{d.name}</option>)}
              </select>
              <select style={G.inp} value={fr} onChange={e => setFr(e.target.value)}>
                <option value="All">All Reply Status</option>{REPLY_STATUS.map(s=><option key={s}>{s}</option>)}
              </select>
            </div>
            {filtered.length===0
              ? <div style={G.empty}>No cases match the filters.</div>
              : filtered.map(c => <CRow key={c.id} c={c} onOpen={() => setSelected(c)}/>)
            }
          </div>
        )}

        {/* USERS */}
        {screen==="users" && (
          <div style={G.card}>
            <div style={G.cHead}>
              <span style={G.cTitle}>Defence Representatives ({drUsers.length})</span>
              <span style={{ fontSize:11, color:"#3d5270" }}>Manage users in Supabase dashboard</span>
            </div>
            {drUsers.map(dr => {
              const t = active.filter(c => c.assignedDR===dr.emp_id).length;
              const p = active.filter(c => c.assignedDR===dr.emp_id && c.replyStatus==="Pending RS").length;
              return (
                <div key={dr.emp_id} style={{ ...G.tr, cursor:"default" }}
                  onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                  onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <div style={{ width:36, height:36, background:"#1d4ed820", borderRadius:9, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18 }}>⚖️</div>
                  <div style={{ flex:1 }}>
                    <div style={G.cname}>{dr.name}</div>
                    <div style={G.csub}>{dr.emp_id} · {dr.email}</div>
                  </div>
                  <div style={{ textAlign:"right" }}>
                    <div style={{ fontSize:16, fontWeight:800, color:"#3b82f6" }}>{t} cases</div>
                    {p>0 && <div style={{ fontSize:10, color:"#eab308" }}>{p} pending approval</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ARCHIVES */}
        {screen==="archived" && (
          <div style={G.card}>
            <div style={G.cHead}><span style={G.cTitle}>Archived Cases ({archived.length})</span></div>
            {archived.length===0
              ? <div style={G.empty}>No archived cases.</div>
              : archived.map(c => (
                <div key={c.id} style={{ ...G.tr, opacity:.6 }} onClick={() => setSelected(c)}>
                  <div style={G.cid}>{c.id}</div>
                  <div style={{ flex:1 }}><div style={G.cname}>{c.empName}</div><div style={G.csub}>{c.chargeType} · {c.drName}</div></div>
                  <Bdg text={c.stage} color={SC[c.stage]}/>
                </div>
              ))
            }
          </div>
        )}
      </div>

      {selected && <CaseModal c={selected} user={user} saving={saving} onClose={() => setSelected(null)} onSave={saveCase}/>}
      {showForm  && <CaseForm form={form} setForm={setForm} users={users||[]} editMode={editMode}
        onClose={() => { setShowForm(false); setForm(BLANK); setEditMode(false); }}
        onSave={submitForm}
      />}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   DR DASHBOARD
══════════════════════════════════════════════════════════ */
function DRDashboard({ user, cases, fetchCases, onLogout }) {
  const [screen,   setScreen]   = useState("my");
  const [selected, setSelected] = useState(null);
  const [saving,   setSaving]   = useState(false);
  const [srch,     setSrch]     = useState("");

  const myCases    = useMemo(() => cases.filter(c => !c.archived && c.assignedDR===user.empId), [cases,user]);
  const otherCases = useMemo(() => cases.filter(c => !c.archived && c.assignedDR!==user.empId), [cases,user]);
  const urgent     = useMemo(() => myCases.filter(c => { const d=daysLeft(c.replyDeadline); return d!==null&&d<=7&&d>=0; }), [myCases]);
  const needAction = useMemo(() => myCases.filter(c => c.replyStatus==="Not Started"||c.replyStatus==="Draft Saved"), [myCases]);
  const sortedMy   = useMemo(() => [...myCases].sort((a,b) => { const da=daysLeft(a.replyDeadline)??999, db=daysLeft(b.replyDeadline)??999; return da-db; }), [myCases]);
  const filteredOther = useMemo(() => otherCases.filter(c => !srch||c.empName?.toLowerCase().includes(srch.toLowerCase())||c.id?.toLowerCase().includes(srch.toLowerCase())), [otherCases,srch]);

  async function saveCase(upd) {
    setSaving(true);
    const ok = await saveToSupabase(upd, fetchCases);
    setSaving(false);
    if (ok) setSelected(upd);
  }

  return (
    <div style={G.app}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');*{box-sizing:border-box}`}</style>

      <div style={G.hdr}>
        <div style={G.hdrIn}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <div style={G.lBox}>⚖️</div>
            <div><div style={G.lTxt}>CBOA Defence</div><span style={G.lSub}>Case Management</span></div>
          </div>
          <div style={{ display:"flex", gap:2, background:"#080c14", border:"1px solid #131d30", borderRadius:10, padding:3 }}>
            <button style={G.navBtn(screen==="my")}  onClick={() => setScreen("my")}>My Cases</button>
            <button style={G.navBtn(screen==="all")} onClick={() => setScreen("all")}>Region Cases</button>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8, background:"#04784010", border:"1px solid #04784030", borderRadius:20, padding:"5px 12px" }}>
            <span>⚖️</span>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:"#fff" }}>{user.name}</div>
              <div style={{ fontSize:9, color:"#4ade80" }}>Defence Representative</div>
            </div>
            <button style={{ background:"none", border:"none", color:"#3d5270", cursor:"pointer", fontSize:11 }} onClick={onLogout}>↩ Logout</button>
          </div>
        </div>
      </div>

      <div style={G.main}>
        {screen==="my" && <>
          {/* Stats */}
          <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, marginBottom:16 }}>
            {[
              [myCases.length,                                    "#3b82f6","My Cases"],
              [needAction.length,                                 "#f97316","Need Action"],
              [urgent.length,                                     "#ef4444","Due This Week"],
              [myCases.filter(c=>c.stage==="Closed").length,     "#22c55e","Closed"],
            ].map(([n,c,l]) => (
              <div key={l} style={{ background:"#0a0e1a", border:`1px solid ${c}22`, borderRadius:12, padding:"14px 16px" }}>
                <div style={{ fontSize:24, fontWeight:900, color:c }}>{n}</div>
                <div style={{ fontSize:10, color:"#2d3f58", marginTop:4, textTransform:"uppercase", letterSpacing:1 }}>{l}</div>
              </div>
            ))}
          </div>

          {needAction.length>0 && (
            <div style={{ background:"#f9730610", border:"1px solid #f9730630", borderRadius:10, padding:"10px 14px", marginBottom:14, fontSize:12, color:"#fdba74" }}>
              ⚠️ <strong>{needAction.length} case{needAction.length>1?"s":""}</strong> require your reply. Please submit before the deadline.
            </div>
          )}

          <div style={G.card}>
            <div style={G.cHead}><span style={G.cTitle}>My Assigned Cases — sorted by deadline urgency</span></div>
            {sortedMy.length===0
              ? <div style={G.empty}>No cases assigned to you yet.</div>
              : sortedMy.map(c => {
                const dl = daysLeft(c.replyDeadline);
                return (
                  <div key={c.id} style={{ ...G.tr, borderLeft:`3px solid ${urgColor(dl)}` }}
                    onClick={() => setSelected(c)}
                    onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                    onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                    <div style={{ minWidth:88 }}>
                      <div style={G.cid}>{c.id}</div>
                      <div style={{ fontSize:9, color:"#1e2840" }}>{c.branch}</div>
                    </div>
                    <div style={{ flex:1 }}>
                      <div style={G.cname}>{c.empName} <span style={{ fontSize:10, color:"#3d5270" }}>({c.empId})</span></div>
                      <div style={G.csub}>{c.chargeType} · Deadline: <span style={{ color:urgColor(dl), fontWeight:700 }}>{c.replyDeadline||"Not set"}</span></div>
                    </div>
                    <div style={{ display:"flex", flexDirection:"column", gap:3, alignItems:"flex-end" }}>
                      <Bdg text={c.stage} color={SC[c.stage]}/>
                      <Bdg text={c.replyStatus} color={RC[c.replyStatus]}/>
                    </div>
                  </div>
                );
              })
            }
          </div>
        </>}

        {screen==="all" && (
          <div style={G.card}>
            <div style={G.cHead}><span style={G.cTitle}>All Region Cases — View &amp; Comment Only</span></div>
            <div style={{ padding:"8px 16px", borderBottom:"1px solid #0a0e1a" }}>
              <input style={{ ...G.inp, width:"100%", boxSizing:"border-box" }} placeholder="🔍 Search by name or case ID..." value={srch} onChange={e => setSrch(e.target.value)}/>
            </div>
            {filteredOther.length===0
              ? <div style={G.empty}>No other cases in the region.</div>
              : filteredOther.map(c => (
                <div key={c.id} style={G.tr} onClick={() => setSelected(c)}
                  onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                  onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <div style={{ minWidth:88 }}><div style={G.cid}>{c.id}</div></div>
                  <div style={{ flex:1 }}>
                    <div style={G.cname}>{c.empName}</div>
                    <div style={G.csub}>{c.drName} · {c.chargeType}</div>
                  </div>
                  <Bdg text={c.stage} color={SC[c.stage]}/>
                </div>
              ))
            }
          </div>
        )}
      </div>
      {selected && <CaseModal c={selected} user={user} saving={saving} onClose={() => setSelected(null)} onSave={saveCase}/>}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   CSO DASHBOARD
══════════════════════════════════════════════════════════ */
function CSODashboard({ user, cases, fetchCases, onLogout }) {
  const [selected, setSelected] = useState(null);
  const [saving,   setSaving]   = useState(false);
  const myCases = useMemo(() => cases.filter(c => c.empId===user.empId), [cases,user]);

  async function saveCase(upd) {
    setSaving(true);
    const ok = await saveToSupabase(upd, fetchCases);
    setSaving(false);
    if (ok) setSelected(upd);
  }

  return (
    <div style={G.app}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');*{box-sizing:border-box}`}</style>

      <div style={G.hdr}>
        <div style={G.hdrIn}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <div style={G.lBox}>⚖️</div>
            <div><div style={G.lTxt}>CBOA Defence</div><span style={G.lSub}>Case Management</span></div>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8, background:"#9f123910", border:"1px solid #9f123930", borderRadius:20, padding:"5px 12px" }}>
            <span>📋</span>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:"#fff" }}>{user.name}</div>
              <div style={{ fontSize:9, color:"#fca5a5" }}>Charge Sheeted Official · {user.empId}</div>
            </div>
            <button style={{ background:"none", border:"none", color:"#3d5270", cursor:"pointer", fontSize:11 }} onClick={onLogout}>↩ Logout</button>
          </div>
        </div>
      </div>

      <div style={G.main}>
        <div style={{ background:"#9f123910", border:"1px solid #9f123930", borderRadius:10, padding:"12px 16px", marginBottom:16, fontSize:12, color:"#fca5a5" }}>
          📋 You can view your own case(s) and submit your first-level reply. For any queries, contact your assigned Defence Representative.
        </div>

        {myCases.length===0
          ? (
            <div style={{ ...G.card, padding:48, textAlign:"center" }}>
              <div style={{ fontSize:36, marginBottom:10 }}>✅</div>
              <div style={{ fontSize:15, color:"#dde3f0", fontWeight:700 }}>No active cases found</div>
              <div style={{ fontSize:12, color:"#3d5270", marginTop:6 }}>No charge memos are registered against your Employee ID: <strong>{user.empId}</strong></div>
            </div>
          )
          : myCases.map(c => {
            const dl = daysLeft(c.replyDeadline);
            return (
              <div key={c.id} style={G.card}>
                <div style={{ padding:"16px 18px" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:14 }}>
                    <div>
                      <div style={{ fontSize:10, color:"#3b82f6", fontFamily:"monospace", fontWeight:800 }}>{c.id}</div>
                      <div style={{ fontSize:16, fontWeight:900, color:"#fff", marginTop:2 }}>{c.chargeType}</div>
                      <div style={{ fontSize:11, color:"#3d5270", marginTop:2 }}>Memo: {c.memoNo} · {c.memoDate}</div>
                    </div>
                    <Bdg text={c.stage} color={SC[c.stage]}/>
                  </div>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:14 }}>
                    {[
                      ["Your DR",         c.drName||"—"],
                      ["Reply Deadline",  c.replyDeadline||"Not set"],
                      ["Next Hearing",    c.nextHearing||"Not scheduled"],
                      ["Inquiry Officer", c.inquiryOfficer||"—"],
                    ].map(([l,v]) => (
                      <div key={l} style={{ background:"#05080f", border:`1px solid ${l==="Reply Deadline"&&dl!==null&&dl<=7?"#ef444455":"#131d30"}`, borderRadius:8, padding:"8px 12px" }}>
                        <div style={{ fontSize:10, color:"#3d5270" }}>{l}</div>
                        <div style={{ fontSize:13, fontWeight:700, color:l==="Reply Deadline"?urgColor(dl):"#dde3f0" }}>
                          {v}{l==="Reply Deadline"&&dl!==null?` (${dl<0?"OVERDUE":dl+"d left"})`:""}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginBottom:14 }}>
                    <div style={G.dlbl}>Charges Against You</div>
                    <div style={{ fontSize:12, color:"#8fa3be", lineHeight:1.7 }}>{c.description}</div>
                  </div>
                  <button style={G.btn("#9f1239")} onClick={() => setSelected(c)}>📝 View Details &amp; Submit My Reply</button>
                </div>
              </div>
            );
          })
        }
      </div>
      {selected && <CaseModal c={selected} user={user} saving={saving} onClose={() => setSelected(null)} onSave={saveCase}/>}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   LEADERSHIP / CIRCLE LIAISON DASHBOARD
══════════════════════════════════════════════════════════ */
function LeadershipDashboard({ user, cases, fetchCases, onLogout }) {
  const [selected, setSelected] = useState(null);
  const [saving,   setSaving]   = useState(false);
  const [srch,     setSrch]     = useState("");
  const [fs,       setFs]       = useState("All");

  const visible  = useMemo(() => {
    if (user.role==="circle") return cases.filter(c => !c.archived && c.circle===user.circle);
    return cases.filter(c => !c.archived);
  }, [cases,user]);

  const filtered = useMemo(() => visible.filter(c =>
    (fs==="All"||c.stage===fs) &&
    (!srch || c.empName?.toLowerCase().includes(srch.toLowerCase()) || c.id?.toLowerCase().includes(srch.toLowerCase()))
  ), [visible,fs,srch]);

  async function saveCase(upd) {
    setSaving(true);
    const ok = await saveToSupabase(upd, fetchCases);
    setSaving(false);
    if (ok) setSelected(upd);
  }

  const meta = ROLE_META[user.role] || ROLE_META.leadership;

  return (
    <div style={G.app}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');*{box-sizing:border-box}`}</style>

      <div style={G.hdr}>
        <div style={G.hdrIn}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <div style={G.lBox}>⚖️</div>
            <div><div style={G.lTxt}>CBOA Defence</div><span style={G.lSub}>Case Management</span></div>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:8 }}>
            {[
              [visible.length,                                          "#3b82f6","Total"],
              [visible.filter(c=>c.stage!=="Closed").length,           "#f97316","Open"],
              [visible.filter(c=>c.replyStatus==="Pending RS").length, "#eab308","Pending Approval"],
            ].map(([n,c,l]) => (
              <div key={l} style={{ background:`${c}12`, border:`1px solid ${c}22`, borderRadius:8, padding:"6px 12px", textAlign:"center" }}>
                <div style={{ fontSize:16, fontWeight:900, color:c }}>{n}</div>
                <div style={{ fontSize:9, color:"#3d5270", textTransform:"uppercase" }}>{l}</div>
              </div>
            ))}
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8, background:`${meta.color}10`, border:`1px solid ${meta.color}30`, borderRadius:20, padding:"5px 12px" }}>
            <span style={{ fontSize:16 }}>{meta.icon}</span>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:"#fff" }}>{user.name}</div>
              <div style={{ fontSize:9, color:meta.color }}>{user.title}</div>
            </div>
            <button style={{ background:"none", border:"none", color:"#3d5270", cursor:"pointer", fontSize:11 }} onClick={onLogout}>↩ Logout</button>
          </div>
        </div>
      </div>

      <div style={G.main}>
        <div style={{ background:`${meta.color}08`, border:`1px solid ${meta.color}22`, borderRadius:10, padding:"10px 14px", marginBottom:14, fontSize:12, color:meta.color }}>
          {meta.icon} {user.role==="circle"?`Viewing Circle: ${user.circle}`:"Viewing: All India"} — Read-only access. You may view all cases and post comments.
        </div>

        <div style={G.card}>
          <div style={G.cHead}><span style={G.cTitle}>Cases ({filtered.length})</span></div>
          <div style={{ display:"flex", gap:8, padding:"10px 16px", borderBottom:"1px solid #0a0e1a", flexWrap:"wrap" }}>
            <input style={{ ...G.inp, flex:1 }} placeholder="🔍 Search by name or case ID..." value={srch} onChange={e => setSrch(e.target.value)}/>
            <select style={G.inp} value={fs} onChange={e => setFs(e.target.value)}>
              <option value="All">All Stages</option>{STAGES.map(s=><option key={s}>{s}</option>)}
            </select>
          </div>
          {filtered.length===0
            ? <div style={G.empty}>No cases found.</div>
            : filtered.map(c => (
              <div key={c.id} style={G.tr} onClick={() => setSelected(c)}
                onMouseEnter={e=>e.currentTarget.style.background="#080c14"}
                onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                <div style={{ minWidth:88 }}>
                  <div style={G.cid}>{c.id}</div>
                  <div style={{ fontSize:9, color:"#1e2840" }}>{c.region}</div>
                </div>
                <div style={{ flex:1 }}>
                  <div style={G.cname}>{c.empName}</div>
                  <div style={G.csub}>{c.drName} · {c.chargeType}</div>
                </div>
                <Bdg text={c.stage} color={SC[c.stage]}/>
              </div>
            ))
          }
        </div>
      </div>
      {selected && <CaseModal c={selected} user={user} saving={saving} onClose={() => setSelected(null)} onSave={saveCase}/>}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   LOGIN SCREEN
══════════════════════════════════════════════════════════ */
function Login({ onLogin }) {
  const [empId,   setEmpId]   = useState("");
  const [pw,      setPw]      = useState("");
  const [showPw,  setShowPw]  = useState(false);
  const [err,     setErr]     = useState("");
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState("");

  async function tryLogin() {
    setErr("");
    if (!empId.trim() || !pw.trim()) { setErr("Please enter your Employee ID and Password."); return; }
    setLoading(true);
    try {
      // Step 1: find user row by emp_id
      const { data:userData, error:ue } = await supabase
        .from("users")
        .select("*")
        .eq("emp_id", empId.trim())
        .single();

      if (ue || !userData) { setErr("Employee ID not found. Contact your Regional Secretary."); setLoading(false); return; }

      // Step 2: sign in with email + password via Supabase Auth
      const { data, error:ae } = await supabase.auth.signInWithPassword({ email:userData.email, password:pw.trim() });
      if (ae) { setErr("Incorrect password. Please try again."); setLoading(false); return; }

      onLogin({
        ...data.user,
        role:   userData.role?.toLowerCase(),
        name:   userData.name,
        empId:  userData.emp_id,
        title:  userData.title  || "",
        region: userData.region || "",
        circle: userData.circle || "",
      });
    } catch(e) { console.error(e); setErr("Unexpected error. Please try again."); setLoading(false); }
  }

  return (
    <div style={{ fontFamily:"'DM Sans',sans-serif", minHeight:"100vh", background:"#05080f", display:"flex", alignItems:"center", justifyContent:"center", padding:"20px 16px", position:"relative", overflow:"hidden" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;800&family=DM+Sans:wght@400;500;600;700;800&display=swap');
        *{box-sizing:border-box}
        ::placeholder{color:#2d3f58}
        @keyframes fadeUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
        @keyframes spin{to{transform:rotate(360deg)}}
        .fu{animation:fadeUp .4s ease forwards}
        .fu2{animation:fadeUp .4s .1s ease both}
      `}</style>

      <div style={{ position:"fixed", inset:0, background:"radial-gradient(ellipse 80% 50% at 50% -10%,#1d4ed818 0%,transparent 70%)", pointerEvents:"none" }}/>
      <div style={{ position:"fixed", inset:0, backgroundImage:"linear-gradient(#1e284006 1px,transparent 1px),linear-gradient(90deg,#1e284006 1px,transparent 1px)", backgroundSize:"28px 28px", pointerEvents:"none" }}/>

      <div style={{ width:"100%", maxWidth:400, position:"relative", zIndex:1, display:"flex", flexDirection:"column", gap:14 }}>

        {/* Logo */}
        <div className="fu" style={{ display:"flex", alignItems:"center", gap:12, padding:"0 4px" }}>
          <div style={{ width:48, height:48, background:"linear-gradient(135deg,#1d4ed8,#7c3aed)", borderRadius:14, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24, boxShadow:"0 8px 32px #1d4ed840" }}>⚖️</div>
          <div>
            <div style={{ fontFamily:"'Playfair Display',serif", fontSize:20, fontWeight:800, color:"#fff" }}>CBOA Defence</div>
            <div style={{ fontSize:10, color:"#2d3f58", letterSpacing:1.5, textTransform:"uppercase", marginTop:2 }}>Case Management System</div>
          </div>
        </div>

        {/* Login card */}
        <div className="fu2" style={{ background:"#0a0e1a", border:"1px solid #131d30", borderRadius:16, padding:"24px 22px", boxShadow:"0 20px 60px #00000060" }}>
          <div style={{ fontFamily:"'Playfair Display',serif", fontSize:20, fontWeight:700, color:"#fff", marginBottom:4 }}>Sign In</div>
          <div style={{ fontSize:12, color:"#2d3f58", marginBottom:22 }}>Use your Employee ID and system password</div>

          {/* Employee ID */}
          <div style={{ marginBottom:14 }}>
            <div style={{ fontSize:10, color:"#4b6180", fontWeight:700, textTransform:"uppercase", letterSpacing:.9, marginBottom:6 }}>Employee ID</div>
            <div style={{ display:"flex", alignItems:"center", background:"#05080f", border:`1px solid ${focused==="id"?"#3b82f6":"#1e2840"}`, borderRadius:10, transition:"border-color .2s", overflow:"hidden" }}>
              <span style={{ padding:"0 10px 0 13px", fontSize:14, opacity:.5 }}>👤</span>
              <input style={{ flex:1, background:"transparent", border:"none", color:"#dde3f0", padding:"12px 10px 12px 0", fontSize:13, fontFamily:"'DM Sans',sans-serif", outline:"none" }}
                placeholder="e.g. RS001, DR001, EMP1042"
                value={empId} onChange={e => setEmpId(e.target.value)}
                onFocus={() => setFocused("id")} onBlur={() => setFocused("")}
                onKeyDown={e => e.key==="Enter" && tryLogin()} autoCapitalize="none"
              />
            </div>
          </div>

          {/* Password */}
          <div style={{ marginBottom:14 }}>
            <div style={{ fontSize:10, color:"#4b6180", fontWeight:700, textTransform:"uppercase", letterSpacing:.9, marginBottom:6 }}>Password</div>
            <div style={{ display:"flex", alignItems:"center", background:"#05080f", border:`1px solid ${focused==="pw"?"#3b82f6":"#1e2840"}`, borderRadius:10, transition:"border-color .2s", overflow:"hidden" }}>
              <span style={{ padding:"0 10px 0 13px", fontSize:14, opacity:.5 }}>🔒</span>
              <input style={{ flex:1, background:"transparent", border:"none", color:"#dde3f0", padding:"12px 10px 12px 0", fontSize:13, fontFamily:"'DM Sans',sans-serif", outline:"none" }}
                type={showPw?"text":"password"} placeholder="Enter your password"
                value={pw} onChange={e => setPw(e.target.value)}
                onFocus={() => setFocused("pw")} onBlur={() => setFocused("")}
                onKeyDown={e => e.key==="Enter" && tryLogin()}
              />
              <button style={{ background:"none", border:"none", cursor:"pointer", padding:"0 13px", fontSize:14, opacity:.4 }} onClick={() => setShowPw(v => !v)}>
                {showPw?"🙈":"👁️"}
              </button>
            </div>
          </div>

          {err && (
            <div style={{ background:"#9f123918", border:"1px solid #9f123940", borderRadius:8, padding:"9px 12px", fontSize:12, color:"#fca5a5", marginBottom:14, display:"flex", gap:8, alignItems:"flex-start" }}>
              ⚠️ {err}
            </div>
          )}

          <div style={{ textAlign:"right", marginBottom:18 }}>
            <span style={{ fontSize:11, color:"#1e2840" }}>Forgot password? Contact your Regional Secretary</span>
          </div>

          <button
            style={{ width:"100%", background:"linear-gradient(135deg,#1d4ed8,#2563eb)", color:"#fff", border:"none", borderRadius:10, padding:"13px", fontSize:14, fontWeight:700, cursor:"pointer", opacity:loading?0.7:1, transition:"opacity .2s" }}
            onClick={tryLogin} disabled={loading}>
            {loading
              ? <span style={{ display:"flex", alignItems:"center", gap:8, justifyContent:"center" }}>
                  <span style={{ width:14, height:14, border:"2px solid #ffffff40", borderTop:"2px solid #fff", borderRadius:"50%", display:"inline-block", animation:"spin .7s linear infinite" }}/>
                  Signing in...
                </span>
              : "Sign In →"
            }
          </button>
        </div>

        <div style={{ textAlign:"center", fontSize:10, color:"#0d1420", paddingBottom:8 }}>
          CBOA Defence CMS · For authorised personnel only · Confidential
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   ROOT APP
══════════════════════════════════════════════════════════ */
export default function App() {
  const [user,  setUser]  = useState(null);
  const [cases, setCases] = useState([]);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    fetchCases();
    fetchUsers();
  }, []);

  async function fetchCases() {
    const { data, error } = await supabase.from("cases").select("*").order("created_at", { ascending:false });
    if (error) { console.error("fetchCases error:", error); return; }
    setCases((data||[]).map(formatCase));
  }

  async function fetchUsers() {
    const { data, error } = await supabase.from("users").select("*");
    if (error) { console.error("fetchUsers error:", error); return; }
    setUsers(data||[]);
  }

  if (!user) return <Login onLogin={setUser}/>;

  const props = { user, cases, setCases, fetchCases, users, onLogout:() => setUser(null) };

  if (user.role==="rs")                                return <RSDashboard        {...props}/>;
  if (user.role==="dr")                                return <DRDashboard        {...props}/>;
  if (user.role==="cso")                               return <CSODashboard       {...props}/>;
  if (user.role==="leadership"||user.role==="circle")  return <LeadershipDashboard{...props}/>;
  return <div style={{ color:"#fff", padding:40 }}>Role not configured. Contact admin.</div>;
}
