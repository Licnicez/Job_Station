import { useState, useRef } from "react";

// ─── CONSTANTS ───────────────────────────────────────────────
const POSITIONS = [
  { id: "fry",     label: "เตาทอด",       emoji: "🍟", color: "#FF6B35", bg: "#FF6B3518" },
  { id: "stir",    label: "เตาผัด",       emoji: "🥘", color: "#E91E8C", bg: "#E91E8C18" },
  { id: "checker", label: "เช็คเกอร์",    emoji: "✅", color: "#00C896", bg: "#00C89618" },
  { id: "warm",    label: "วอม/ไก่ทาซอส", emoji: "🍗", color: "#FFB800", bg: "#FFB80018" },
  { id: "service", label: "เซอวิส",       emoji: "🛎️", color: "#7C6FFF", bg: "#7C6FFF18" },
];
const DAYS        = ["จันทร์","อังคาร","พุธ","พฤหัส","ศุกร์","เสาร์","อาทิตย์"];
const DAYS_SHORT  = ["จ","อ","พ","พฤ","ศ","ส","อา"];
const SHIFTS      = ["กะเช้า","กะบ่าย","กะดึก"];
const ROLES       = ["พนักงาน","ดิวตี้","ผู้จัดการ"];
const genId       = () => Math.random().toString(36).substr(2,9);

// ─── APP ─────────────────────────────────────────────────────
export default function App() {
  // ── Settings ──
  const [shopName, setShopName]       = useState("ร้านของคุณ");
  const [lineToken, setLineToken]     = useState("");
  const [editingShop, setEditingShop] = useState(false);
  const [showSettings, setShowSettings]  = useState(false);

  // ── Users & Auth ──
  const [users, setUsers] = useState([
    { id: "u1", name: "พนักงาน",   role: "พนักงาน", pin: "1111" },
    { id: "u2", name: "ดิวตี้",  role: "ดิวตี้",   pin: "2222" },
    { id: "u3", name: "ผู้จัดการ",   role: "ผู้จัดการ", pin: "3333" },
  ]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loginName,   setLoginName]   = useState("");
  const [loginPin,    setLoginPin]    = useState("");
  const [loginError,  setLoginError]  = useState("");

  // ── Job schedule ──
  const [jobs, setJobs]             = useState({});   // key→{employeeId, day, shift, posId, status, image}
  const [selectedDay, setSelectedDay]     = useState(0);
  const [selectedShift, setSelectedShift] = useState("กะเช้า");
  
  // เก็บรูปภาพชั่วคราวก่อนกดส่งงาน
  const [tempImages, setTempImages] = useState({});

  // ── Tabs ──
  const [tab, setTab] = useState("assign"); // assign|overview|approve|lineguide

  // ── User mgmt ──
  const [newName, setNewName]   = useState("");
  const [newRole, setNewRole]   = useState("พนักงาน");
  const [newPin,  setNewPin]    = useState("");

  // ── Toast ──
  const [toast, setToast] = useState(null);
  const showToast = (msg, type="ok") => { setToast({msg,type}); setTimeout(()=>setToast(null),2500); };

  // ─── helpers ───
  const jKey = (d,s,p) => `${d}-${s}-${p}`;
  const getAssigned = (d,s,p) => { const j=jobs[jKey(d,s,p)]; return j ? users.find(u=>u.id===j.employeeId)||null : null; };
  const getEmpJob   = (eId,d,s) => {
    const k = Object.keys(jobs).find(k=>jobs[k].employeeId===eId&&jobs[k].day===d&&jobs[k].shift===s);
    return k ? POSITIONS.find(p=>p.id===jobs[k].posId)||null : null;
  };

  const assignJob = (d,s,p,eId) => {
    setJobs(prev=>{
      const next={...prev};
      if(!eId){ delete next[jKey(d,s,p)]; return next; }
      // remove prev pos same shift
      Object.keys(next).forEach(k=>{ if(next[k].employeeId===eId&&next[k].day===d&&next[k].shift===s) delete next[k]; });
      next[jKey(d,s,p)] = { employeeId:eId, day:d, shift:s, posId:p, status:"pending" };
      return next;
    });
  };

  const pendingApprove = Object.values(jobs).filter(j=>j.status==="pending");
  const approveJob = (key) => {
    setJobs(prev=>({...prev,[key]:{...prev[key],status:"approved"}}));
    showToast("✅ Approve แล้ว");
  };
  const rejectJob = (key) => {
    setJobs(prev=>{ const n={...prev}; delete n[key]; return n; });
    setTempImages(prev=>{ const n={...prev}; delete n[key]; return n; }); // ลบรูปชั่วคราวทิ้ง
    showToast("❌ ปฏิเสธงานแล้ว","err");
  };

  // ─── ฟังก์ชันส่งงานพร้อมรูป ───
  const submitJobDone = (key) => {
    const imageBase64 = tempImages[key];
    if(!imageBase64) {
      showToast("⚠️ กรุณาอัปโหลดรูปภาพผลงานก่อน", "err");
      return;
    }
    
    setJobs(prev=>({...prev,[key]:{...prev[key], status:"submitted", image: imageBase64}}));
    showToast("📤 ส่งงานพร้อมรูปแล้ว รอ Approve");
    if(lineToken){ sendLineNotify(key); }
  };

  // ─── อัปโหลดรูปแปลงเป็น Base64 ───
  const handleImageChange = (e, key) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setTempImages(prev => ({...prev, [key]: reader.result}));
      };
      reader.readAsDataURL(file);
    }
  };

  // ─── LINE Notification ───
  // หมายเหตุ: โค้ดนี้ใช้สำหรับ LINE Notify แบบใช้ Token 43 ตัวอักษร (ง่ายและเหมาะกับ Frontend)
  const sendLineNotify = async (key) => {
    const j = jobs[key];
    if(!j) return;
    const emp  = users.find(u=>u.id===j.employeeId);
    const pos  = POSITIONS.find(p=>p.id===j.posId);
    const msg  = `📋 ${shopName}\n👤 ${emp?.name||"-"} ส่งงานพร้อมรูปภาพแล้ว\n📍 ${pos?.label||"-"} | ${DAYS[j.day]} ${j.shift}\n⏳ รอ Approve จากดิวตี้/ผจก.`;
    try {
      await fetch("https://notify-api.line.me/api/notify",{
        method:"POST",
        headers:{"Content-Type":"application/x-www-form-urlencoded","Authorization":`Bearer ${lineToken}`},
        body:`message=${encodeURIComponent(msg)}`
      });
    } catch(e){ console.warn("Line Notify error",e); }
  };

  // ─── login ───
  const doLogin = () => {
    const u = users.find(u=>u.name===loginName && u.pin===loginPin);
    if(!u){ setLoginError("ชื่อหรือ PIN ไม่ถูกต้อง"); return; }
    setCurrentUser(u);
    setLoginName(""); setLoginPin(""); setLoginError("");
    showToast(`ยินดีต้อนรับ ${u.name} (${u.role})`);
  };

  const canApprove = currentUser && (currentUser.role==="ดิวตี้"||currentUser.role==="ผู้จัดการ");
  const canAssign  = currentUser && (currentUser.role==="ดิวตี้"||currentUser.role==="ผู้จัดการ");

  // ─── PDF Export ───
  const exportPDF = () => {
    const w = window.open("","_blank");
    const rows = users.flatMap(emp =>
      SHIFTS.flatMap(shift =>
        DAYS.map((_,di)=>{
          const pos = getEmpJob(emp.id,di,shift);
          return { emp:emp.name, role:emp.role, shift, day:DAYS[di], pos:pos?.label||"-", emoji:pos?.emoji||"" };
        })
      )
    );

    const grouped = {};
    users.forEach(u=>{ grouped[u.name]={}; DAYS.forEach(d=>{ grouped[u.name][d]={}; SHIFTS.forEach(s=>{ grouped[u.name][d][s]="-"; }); }); });
    Object.values(jobs).forEach(j=>{
      const emp=users.find(u=>u.id===j.employeeId);
      const pos=POSITIONS.find(p=>p.id===j.posId);
      if(emp&&pos) grouped[emp.name][DAYS[j.day]][j.shift]=`${pos.emoji} ${pos.label}`;
    });

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap');
  *{margin:0;padding:0;box-sizing:border-box;}
  body{font-family:'Sarabun',sans-serif;background:#fff;padding:28px;color:#1a1a1a;font-size:13px;}
  .header{text-align:center;margin-bottom:20px;border-bottom:3px solid #FF6B35;padding-bottom:14px;}
  .shop{font-size:26px;font-weight:800;color:#FF6B35;letter-spacing:-0.5px;}
  .subtitle{font-size:13px;color:#888;margin-top:4px;}
  .meta{display:flex;justify-content:space-between;margin-bottom:12px;font-size:12px;color:#888;}
  table{width:100%;border-collapse:collapse;font-size:12px;}
  th{background:#FF6B35;color:#fff;padding:8px 6px;text-align:center;font-weight:700;font-size:12px;}
  th.emp{background:#1a1a1a;text-align:left;padding-left:10px;}
  td{padding:7px 6px;border:1px solid #eee;text-align:center;vertical-align:middle;}
  td.name{font-weight:700;background:#fafafa;text-align:left;padding-left:10px;border-left:3px solid #FF6B35;}
  td.shift{font-size:11px;color:#aaa;background:#fafafa;text-align:left;padding-left:16px;}
  tr:hover td{background:#fff8f5;}
  .badge{display:inline-block;border-radius:4px;padding:2px 6px;font-size:11px;font-weight:600;}
  .fry{background:#FF6B3518;color:#FF6B35;}
  .stir{background:#E91E8C18;color:#E91E8C;}
  .checker{background:#00C89618;color:#00C896;}
  .warm{background:#FFB80018;color:#a07800;}
  .service{background:#7C6FFF18;color:#7C6FFF;}
  .footer{margin-top:20px;font-size:11px;color:#bbb;text-align:right;}
  .legend{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:16px;}
  .litem{display:flex;align-items:center;gap:6px;font-size:12px;}
  .ldot{width:10px;height:10px;border-radius:50%;}
  @media print{body{padding:14px;}.footer{display:none;} button{display:none;}}
</style>
</head><body>
<div class="header">
  <div class="shop">🍳 ${shopName}</div>
  <div class="subtitle">ตารางจัดตำแหน่งพนักงานประจำสัปดาห์</div>
</div>
<div class="meta">
  <span>📅 พิมพ์วันที่: ${new Date().toLocaleDateString("th-TH",{year:"numeric",month:"long",day:"numeric"})}</span>
  <span>👥 พนักงานทั้งหมด: ${users.length} คน</span>
</div>
<div class="legend">
  ${POSITIONS.map(p=>`<div class="litem"><div class="ldot" style="background:${p.color}"></div>${p.emoji} ${p.label}</div>`).join("")}
</div>
<table>
<thead><tr>
  <th class="emp" style="min-width:90px">พนักงาน</th>
  <th style="min-width:70px">กะ</th>
  ${DAYS.map(d=>`<th>${d}</th>`).join("")}
</tr></thead>
<tbody>
${users.map(emp=>SHIFTS.map((shift,si)=>`
<tr>
  ${si===0?`<td class="name" rowspan="3">${emp.name}<br><span style="font-size:10px;font-weight:400;color:#aaa">${emp.role}</span></td>`:""}
  <td class="shift">${shift}</td>
  ${DAYS.map(d=>{
    const v=grouped[emp.name]?.[d]?.[shift]||"-";
    const posId=v==="-"?"":POSITIONS.find(p=>v.includes(p.label))?.id||"";
    return `<td>${v==="-"?'<span style="color:#ddd">—</span>':`<span class="badge ${posId}">${v}</span>`}</td>`;
  }).join("")}
</tr>`).join("")).join("")}
</tbody>
</table>
<div class="footer">สร้างโดย JobStation &bull; ${shopName}</div>
<script>window.onload=()=>window.print();</script>
</body></html>`;
    w.document.write(html);
    w.document.close();
  };

  // ─── RENDER LOGIN ───
  if(!currentUser) return (
    <div style={S.root}>
      <div style={S.bg}/>
      <div style={S.loginWrap}>
        <div style={S.loginCard}>
          <div style={S.loginLogo}>🍳</div>
          <div style={S.loginTitle}>JobStation</div>
          <div style={S.loginSub}>{shopName}</div>
          <div style={S.loginForm}>
            <select style={S.input} value={loginName} onChange={e=>setLoginName(e.target.value)}>
              <option value="">เลือกชื่อพนักงาน...</option>
              {users.map(u=><option key={u.id} value={u.name}>{u.name} ({u.role})</option>)}
            </select>
            <input style={S.input} type="password" placeholder="PIN 4 หลัก" maxLength={4}
              value={loginPin} onChange={e=>setLoginPin(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&doLogin()} />
            {loginError && <div style={S.loginErr}>{loginError}</div>}
            <button style={S.loginBtn} onClick={doLogin}>เข้าสู่ระบบ</button>
          </div>
        </div>
      </div>
    </div>
  );

  // ─── MAIN APP ───
  return (
    <div style={S.root}>
      <div style={S.bg}/>

      {/* Header */}
      <header style={S.header}>
        <div style={S.hInner}>
          <div style={S.logo}>
            <span style={S.logoIcon}>🍳</span>
            <div>
              {editingShop
                ? <input style={{...S.input,...S.shopInput}} value={shopName} autoFocus
                    onChange={e=>setShopName(e.target.value)}
                    onBlur={()=>setEditingShop(false)}
                    onKeyDown={e=>e.key==="Enter"&&setEditingShop(false)}/>
                : <div style={S.logoTitle} onClick={()=>canAssign&&setEditingShop(true)} title={canAssign?"คลิกแก้ชื่อร้าน":""}>{shopName}</div>
              }
              <div style={S.logoSub}>ระบบจัดตำแหน่งพนักงาน</div>
            </div>
          </div>
          <div style={S.hRight}>
            <div style={S.userChip}>
              <div style={{...S.roleDot, background: currentUser.role==="ผู้จัดการ"?"#FFB800":currentUser.role==="ดิวตี้"?"#00C896":"#888"}}/>
              {currentUser.name} · {currentUser.role}
            </div>
            <button style={S.iconBtn} onClick={exportPDF} title="Export PDF">🖨️</button>
            <button style={S.iconBtn} onClick={()=>setShowSettings(s=>!s)} title="ตั้งค่า">⚙️</button>
            <button style={{...S.iconBtn,...S.logoutBtn}} onClick={()=>setCurrentUser(null)}>ออก</button>
          </div>
        </div>
        {/* Tabs */}
        <div style={S.tabBar}>
          {[
            {id:"assign",   label:"⚙️ จัดตำแหน่ง"},
            {id:"overview", label:"📋 ภาพรวม"},
            ...(canApprove?[{id:"approve", label:`✅ Approve${Object.values(jobs).filter(j=>j.status==="submitted").length>0?` (${Object.values(jobs).filter(j=>j.status==="submitted").length})`:"" }`}]:[]),
            {id:"lineguide",label:"💬 Line Bot"},
          ].map(t=>(
            <button key={t.id} style={{...S.tab,...(tab===t.id?S.tabActive:{})}} onClick={()=>setTab(t.id)}>{t.label}</button>
          ))}
        </div>
      </header>

      {/* Settings Panel */}
      {showSettings && (
        <div style={S.settingsPanel}>
          <div style={S.settingsInner}>
            <div style={S.cardTitle}>⚙️ ตั้งค่าระบบ</div>
            <div style={S.settingRow}>
              <label style={S.settingLabel}>Line Notify Token</label>
              <input style={{...S.input,...S.tokenInput}} placeholder="ใส่ Token จาก notify-bot.line.me"
                value={lineToken} onChange={e=>setLineToken(e.target.value)}/>
            </div>
            <div style={{...S.settingRow, marginTop:16}}>
              <div style={S.cardTitle}>👥 จัดการพนักงาน</div>
              <div style={S.addRow}>
                <input style={{...S.input,flex:1}} placeholder="ชื่อ" value={newName} onChange={e=>setNewName(e.target.value)}/>
                <select style={{...S.input,width:100}} value={newRole} onChange={e=>setNewRole(e.target.value)}>
                  {ROLES.map(r=><option key={r}>{r}</option>)}
                </select>
                <input style={{...S.input,width:80}} placeholder="PIN" type="password" maxLength={4} value={newPin} onChange={e=>setNewPin(e.target.value)}/>
                <button style={S.addBtn} onClick={()=>{
                  if(!newName.trim()||newPin.length<4){showToast("กรอกชื่อและ PIN 4 หลัก","err");return;}
                  setUsers(p=>[...p,{id:genId(),name:newName.trim(),role:newRole,pin:newPin}]);
                  setNewName("");setNewPin("");showToast("เพิ่มพนักงานแล้ว");
                }}>+</button>
              </div>
              <div style={S.empList}>
                {users.map(u=>(
                  <div key={u.id} style={S.empRow}>
                    <div style={{...S.empAvatar, background: u.role==="ผู้จัดการ"?"linear-gradient(135deg,#FFB800,#FF6B35)":u.role==="ดิวตี้"?"linear-gradient(135deg,#00C896,#0099cc)":"linear-gradient(135deg,#7C6FFF,#E91E8C)"}}>{u.name[0]}</div>
                    <span style={S.empName}>{u.name}</span>
                    <span style={S.empRole}>{u.role}</span>
                    <button style={S.removeBtn} onClick={()=>setUsers(p=>p.filter(e=>e.id!==u.id))}>×</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <main style={S.main}>
        {/* ── ASSIGN TAB ── */}
        {tab==="assign" && (
          <div style={{width:"100%"}}>
            <div style={S.dayBar}>
              {DAYS.map((d,i)=>(
                <button key={d} style={{...S.dayBtn,...(selectedDay===i?S.dayBtnActive:{})}} onClick={()=>setSelectedDay(i)}>
                  <span style={S.dayS}>{DAYS_SHORT[i]}</span>
                  <span style={S.dayL}>{d}</span>
                </button>
              ))}
            </div>
            <div style={S.shiftBar}>
              {SHIFTS.map(s=>(
                <button key={s} style={{...S.shiftBtn,...(selectedShift===s?S.shiftBtnActive:{})}} onClick={()=>setSelectedShift(s)}>{s}</button>
              ))}
            </div>
            <div style={S.posGrid}>
              {POSITIONS.map(pos=>{
                const assigned = getAssigned(selectedDay,selectedShift,pos.id);
                const key = jKey(selectedDay,selectedShift,pos.id);
                const job = jobs[key];
                const status = job?.status;
                return (
                  <div key={pos.id} style={{...S.posCard, borderColor:pos.color}}>
                    <div style={{...S.posHeader, background:pos.color}}>
                      <span style={S.posEmoji}>{pos.emoji}</span>
                      <span style={S.posLabel}>{pos.label}</span>
                      {status && <span style={{...S.statusBadge,...(status==="approved"?S.sBadgeOk:status==="submitted"?S.sBadgeWait:S.sBadgePend)}}>{status==="approved"?"✅ Approved":status==="submitted"?"📤 รอ Approve":"✏️ Draft"}</span>}
                    </div>
                    <div style={S.posBody}>
                      {assigned
                        ? <div style={S.assignedChip}><span style={{...S.chipDot,background:pos.color}}/>{assigned.name}<span style={S.empRoleSmall}>{assigned.role}</span></div>
                        : <div style={S.unassigned}>ว่าง</div>
                      }
                      {canAssign && (
                        <select style={S.select} value={assigned?.id||""} onChange={e=>assignJob(selectedDay,selectedShift,pos.id,e.target.value||null)}>
                          <option value="">-- เลือกพนักงาน --</option>
                          {users.map(emp=>{
                            const ep=getEmpJob(emp.id,selectedDay,selectedShift);
                            const taken=ep&&ep.id!==pos.id;
                            return <option key={emp.id} value={emp.id} disabled={taken}>{emp.name}{taken?` (${ep.label})`:""}</option>;
                          })}
                        </select>
                      )}
                      
                      {/* ── Employee UI: Upload Image and Submit ── */}
                      {!canAssign && assigned?.id===currentUser.id && status==="pending" && (
                        <div style={S.uploadContainer}>
                          <label style={S.uploadLabel}>
                            📸 แนบรูปถ่ายผลงาน
                            <input type="file" accept="image/*" onChange={(e)=>handleImageChange(e, key)} style={{display:"none"}} />
                          </label>
                          {tempImages[key] && <img src={tempImages[key]} style={S.previewImg} alt="Preview" />}
                          <button style={S.submitBtn} onClick={()=>submitJobDone(key)}>📤 ส่งงาน</button>
                        </div>
                      )}

                      {!canAssign && assigned?.id===currentUser.id && status==="submitted" && (
                        <div style={{...S.statusBadge,...S.sBadgeWait,marginTop:6}}>📤 รอ Approve</div>
                      )}
                      {!canAssign && assigned?.id===currentUser.id && status==="approved" && (
                        <div style={{...S.statusBadge,...S.sBadgeOk,marginTop:6}}>✅ Approved!</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── OVERVIEW TAB ── */}
        {tab==="overview" && (
          <div style={{width:"100%"}}>
            <div style={S.viewHeader}>
              <div style={S.viewTitle}>📋 ตารางงานทั้งสัปดาห์ — {shopName}</div>
              <button style={S.pdfBtn} onClick={exportPDF}>🖨️ Export PDF</button>
            </div>
            {users.length===0
              ? <div style={S.empty}>ยังไม่มีพนักงาน</div>
              : <div style={S.tableWrap}>
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={{...S.th,...S.thEmp}}>พนักงาน</th>
                        <th style={{...S.th,minWidth:80}}>กะ</th>
                        {DAYS.map(d=><th key={d} style={S.th}>{d}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {users.map(emp=>SHIFTS.map((shift,si)=>(
                        <tr key={`${emp.id}-${shift}`} style={si===0?S.trTop:{}}>
                          {si===0&&<td style={S.tdName} rowSpan={3}><div style={S.tdEmpName}>{emp.name}</div><div style={S.tdEmpRole}>{emp.role}</div></td>}
                          <td style={S.tdShift}>{shift}</td>
                          {DAYS.map((_,di)=>{
                            const pos=getEmpJob(emp.id,di,shift);
                            const k=pos?jKey(di,shift,pos.id):null;
                            const jobData=k?jobs[k]:null;
                            return (
                              <td key={di} style={S.td}>
                                {pos
                                  ? <div style={{...S.cellBadge,background:pos.bg,borderColor:pos.color,color:pos.color}}>
                                      {pos.emoji} {pos.label}
                                      {jobData?.status==="approved"&&<span style={S.stIcon}>✅</span>}
                                      {jobData?.status==="submitted"&&<span style={S.stIcon}>📤{jobData.image?"📸":""}</span>}
                                    </div>
                                  : <span style={S.cellDash}>—</span>}
                              </td>
                            );
                          })}
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
            }
          </div>
        )}

        {/* ── APPROVE TAB ── */}
        {tab==="approve" && canApprove && (
          <div style={{width:"100%"}}>
            <div style={S.viewTitle}>✅ รายการรอ Approve</div>
            {Object.values(jobs).filter(j=>j.status==="submitted" || j.status==="pending").length===0
              ? <div style={S.empty}>ไม่มีรายการรอ Approve ✨</div>
              : null
            }
            {["submitted","pending"].map(filterStatus=>{
              const items = Object.entries(jobs).filter(([_,j])=>j.status===filterStatus);
              if(items.length===0) return null;
              return (
                <div key={filterStatus} style={{marginBottom:24}}>
                  <div style={S.approveSection}>{filterStatus==="submitted"?"📤 พนักงานส่งงานแล้ว รอ Approve":"✏️ Draft (จัดไว้แล้ว ยังไม่ได้ส่ง)"}</div>
                  <div style={S.approveGrid}>
                    {items.map(([key,j])=>{
                      const emp=users.find(u=>u.id===j.employeeId);
                      const pos=POSITIONS.find(p=>p.id===j.posId);
                      return (
                        <div key={key} style={{...S.approveCard, borderColor:pos?.color||"#444"}}>
                          <div style={{...S.approveTop, background:pos?.color||"#444"}}>
                            <span>{pos?.emoji} {pos?.label}</span>
                            <span style={S.approveDay}>{DAYS[j.day]} · {j.shift}</span>
                          </div>
                          <div style={S.approveBody}>
                            <div style={S.approveEmp}>👤 {emp?.name||"?"} <span style={S.empRoleSmall}>{emp?.role}</span></div>
                            
                            {/* แสดงรูปภาพที่พนักงานอัปโหลดมา */}
                            {j.image && (
                              <img src={j.image} style={S.uploadedImage} alt="Job proof" />
                            )}
                            
                            <div style={S.approveActions}>
                              {filterStatus==="submitted"&&<button style={S.approveBtn} onClick={()=>approveJob(key)}>✅ Approve</button>}
                              <button style={S.rejectBtn}  onClick={()=>rejectJob(key)}>✕ ยกเลิกงาน</button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── LINE GUIDE TAB ── */}
        {tab==="lineguide" && (
          <div style={{width:"100%",maxWidth:680}}>
            <div style={S.viewTitle}>💬 วิธีเชื่อม Line Notify</div>
            <div style={S.guideBox}>
              {[
                { step:"1", title:"ไปที่ notify-bot.line.me", body:"เปิดเว็บ https://notify-bot.line.me แล้วกด Login ด้วยบัญชี Line" },
                { step:"2", title:"สร้าง Token ใหม่", body:'กด "Generate access token" → ตั้งชื่อ (เช่น "JobStation") → เลือกกลุ่มไลน์ที่ต้องการรับแจ้งเตือน' },
                { step:"3", title:"Copy Token", body:"Copy Token ที่ได้ (ยาวประมาณ 43 ตัวอักษร) — จะแสดงครั้งเดียว!" },
                { step:"4", title:"ใส่ใน JobStation", body:'กด ⚙️ ด้านบน → ช่อง "Line Notify Token" → วาง Token แล้วกด Enter' },
                { step:"5", title:"ทดสอบ", body:"พนักงานกด 📤 ส่งงานเสร็จแล้ว → กลุ่มไลน์จะได้รับแจ้งเตือนทันที" },
              ].map(g=>(
                <div key={g.step} style={S.guideStep}>
                  <div style={S.guideNum}>{g.step}</div>
                  <div>
                    <div style={S.guideTitle}>{g.title}</div>
                    <div style={S.guideBody}>{g.body}</div>
                  </div>
                </div>
              ))}
              <div style={S.guideNote}>
                ⚠️ <strong>ข้อควรระวัง:</strong> การส่งข้อความด้วย Line Notify รองรับแค่ข้อความ (Text) เท่านั้น หากต้องการส่งรูปภาพที่พนักงานอัปโหลดเข้ากลุ่มไลน์ด้วย จำเป็นต้องมีระบบ Backend (เช่น Node.js) เพื่อรองรับการ Upload File ครับ
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Toast */}
      {toast && (
        <div style={{...S.toast, background:toast.type==="err"?"#ff4444":"#00C896"}}>{toast.msg}</div>
      )}
    </div>
  );
}

// ─── STYLES ──────────────────────────────────────────────────
const S = {
  root:{ minHeight:"100vh", background:"#0D0D12", color:"#F0EDE8", fontFamily:"'Sarabun','Noto Sans Thai',sans-serif", position:"relative", overflowX:"hidden" },
  bg:{ position:"fixed", inset:0, backgroundImage:"radial-gradient(ellipse at 15% 15%,#1a0f50 0%,transparent 55%),radial-gradient(ellipse at 85% 85%,#0d2a18 0%,transparent 55%)", pointerEvents:"none", zIndex:0 },

  // Login
  loginWrap:{ position:"relative", zIndex:1, display:"flex", alignItems:"center", justifyContent:"center", minHeight:"100vh" },
  loginCard:{ background:"#ffffff0a", border:"1px solid #ffffff15", borderRadius:20, padding:"40px 36px", width:320, backdropFilter:"blur(16px)", textAlign:"center" },
  loginLogo:{ fontSize:48, marginBottom:8, filter:"drop-shadow(0 0 20px #FF6B3566)" },
  loginTitle:{ fontSize:26, fontWeight:800, background:"linear-gradient(90deg,#FF6B35,#FFB800)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent", marginBottom:4 },
  loginSub:{ color:"#888", fontSize:13, marginBottom:24 },
  loginForm:{ display:"flex", flexDirection:"column", gap:10 },
  loginErr:{ color:"#ff6b6b", fontSize:13, padding:"6px 10px", background:"#ff000015", borderRadius:8 },
  loginBtn:{ padding:"10px 0", borderRadius:10, border:"none", background:"linear-gradient(90deg,#FF6B35,#FFB800)", color:"#fff", fontWeight:800, fontSize:15, cursor:"pointer", fontFamily:"inherit", marginTop:4 },

  // Header
  header:{ position:"relative", zIndex:10, borderBottom:"1px solid #ffffff12", background:"#0D0D12cc", backdropFilter:"blur(14px)" },
  hInner:{ maxWidth:1200, margin:"0 auto", padding:"12px 20px", display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10 },
  logo:{ display:"flex", alignItems:"center", gap:12 },
  logoIcon:{ fontSize:28, filter:"drop-shadow(0 0 10px #FF6B3566)" },
  logoTitle:{ fontSize:20, fontWeight:800, background:"linear-gradient(90deg,#FF6B35,#FFB800)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent", cursor:"pointer" },
  logoSub:{ fontSize:11, color:"#666", marginTop:-2 },
  shopInput:{ fontSize:18, fontWeight:800, background:"transparent", border:"none", borderBottom:"2px solid #FF6B35", outline:"none", color:"#FF6B35", padding:"0 4px", width:160 },
  hRight:{ display:"flex", alignItems:"center", gap:8 },
  userChip:{ display:"flex", alignItems:"center", gap:6, background:"#ffffff0a", border:"1px solid #ffffff15", borderRadius:20, padding:"5px 12px", fontSize:13 },
  roleDot:{ width:8, height:8, borderRadius:"50%", flexShrink:0 },
  iconBtn:{ width:34, height:34, borderRadius:8, border:"1px solid #ffffff15", background:"#ffffff08", color:"#ccc", cursor:"pointer", fontSize:16, display:"flex", alignItems:"center", justifyContent:"center" },
  logoutBtn:{ color:"#ff8888", borderColor:"#ff444430" },

  // Tabs
  tabBar:{ maxWidth:1200, margin:"0 auto", padding:"0 20px 0", display:"flex", gap:4, flexWrap:"wrap" },
  tab:{ padding:"8px 16px", borderRadius:"8px 8px 0 0", border:"1px solid transparent", borderBottom:"none", background:"transparent", color:"#666", cursor:"pointer", fontSize:13, fontFamily:"inherit", transition:"all 0.15s" },
  tabActive:{ background:"#ffffff0d", color:"#fff", borderColor:"#ffffff15" },

  // Settings
  settingsPanel:{ position:"relative", zIndex:9, background:"#13131a", borderBottom:"1px solid #ffffff10" },
  settingsInner:{ maxWidth:1200, margin:"0 auto", padding:"20px" },
  settingRow:{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" },
  settingLabel:{ fontSize:13, color:"#888", minWidth:120 },
  tokenInput:{ flex:1, maxWidth:400, fontFamily:"monospace", fontSize:12 },

  // Main
  main:{ position:"relative", zIndex:1, maxWidth:1200, margin:"0 auto", padding:"20px 16px", display:"flex", flexWrap:"wrap", gap:20 },

  // Day/Shift bars
  dayBar:{ display:"flex", gap:6, marginBottom:12, flexWrap:"wrap" },
  dayBtn:{ padding:"7px 13px", borderRadius:10, border:"1px solid #ffffff12", background:"#ffffff06", color:"#888", cursor:"pointer", fontSize:13, fontFamily:"inherit", transition:"all .15s" },
  dayBtnActive:{ background:"#FF6B3520", borderColor:"#FF6B35", color:"#FF6B35", fontWeight:700 },
  dayS:{ display:"none" }, dayL:{ display:"inline" },
  shiftBar:{ display:"flex", gap:8, marginBottom:20 },
  shiftBtn:{ padding:"5px 16px", borderRadius:20, border:"1px solid #ffffff12", background:"#ffffff06", color:"#888", cursor:"pointer", fontSize:13, fontFamily:"inherit", transition:"all .15s" },
  shiftBtnActive:{ background:"#FFB80020", borderColor:"#FFB800", color:"#FFB800", fontWeight:600 },

  // Position Cards
  posGrid:{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))", gap:16 },
  posCard:{ border:"1.5px solid", borderRadius:14, overflow:"hidden", background:"#ffffff06", backdropFilter:"blur(8px)" },
  posHeader:{ padding:"12px 14px", display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" },
  posEmoji:{ fontSize:20 },
  posLabel:{ fontWeight:700, fontSize:14, color:"#fff", flex:1 },
  statusBadge:{ fontSize:10, fontWeight:700, borderRadius:10, padding:"2px 8px" },
  sBadgeOk:{ background:"#00C89630", color:"#00C896" },
  sBadgeWait:{ background:"#FFB80030", color:"#FFB800" },
  sBadgePend:{ background:"#ffffff15", color:"#888" },
  posBody:{ padding:12, display:"flex", flexDirection:"column", gap:8 },
  assignedChip:{ display:"flex", alignItems:"center", gap:8, background:"#ffffff0d", borderRadius:8, padding:"6px 10px", fontSize:14, fontWeight:600 },
  chipDot:{ width:8, height:8, borderRadius:"50%", flexShrink:0 },
  unassigned:{ fontSize:13, color:"#444", fontStyle:"italic", textAlign:"center", padding:"4px 0" },
  empRoleSmall:{ fontSize:10, color:"#aaa", fontWeight:400, marginLeft:4 },

  // ─── Image Upload UI Styles ───
  uploadContainer:{ display:"flex", flexDirection:"column", gap:8, marginTop:4 },
  uploadLabel:{ background:"#ffffff10", border:"1px dashed #ffffff40", borderRadius:8, padding:"10px", textAlign:"center", fontSize:12, color:"#ccc", cursor:"pointer", transition:"0.2s" },
  previewImg:{ width:"100%", height:100, objectFit:"cover", borderRadius:8, border:"1px solid #ffffff20" },
  uploadedImage:{ width:"100%", height:140, objectFit:"cover", borderRadius:8, border:"1px solid #ffffff20", margin:"6px 0" },
  submitBtn:{ padding:"8px 0", borderRadius:8, border:"none", background:"linear-gradient(90deg,#00C896,#0099cc)", color:"#fff", fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit" },

  // Table
  viewHeader:{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:10, width:"100%" },
  viewTitle:{ fontSize:17, fontWeight:700, marginBottom:4 },
  pdfBtn:{ padding:"7px 16px", borderRadius:8, border:"1px solid #FF6B3560", background:"#FF6B3512", color:"#FF6B35", cursor:"pointer", fontWeight:700, fontSize:13, fontFamily:"inherit" },
  tableWrap:{ overflowX:"auto", width:"100%" },
  table:{ width:"100%", borderCollapse:"collapse", fontSize:12 },
  th:{ padding:"9px 10px", background:"#ffffff0a", borderBottom:"1px solid #ffffff15", color:"#aaa", textAlign:"center", fontWeight:700, whiteSpace:"nowrap" },
  thEmp:{ textAlign:"left", paddingLeft:12, minWidth:90 },
  trTop:{ borderTop:"2px solid #ffffff10" },
  tdName:{ padding:"8px 12px", background:"#ffffff05", borderRight:"1px solid #ffffff10", verticalAlign:"middle" },
  tdEmpName:{ fontWeight:700, fontSize:14, color:"#FFB800" },
  tdEmpRole:{ fontSize:10, color:"#666", marginTop:2 },
  tdShift:{ padding:"6px 10px", fontSize:11, color:"#666", background:"#ffffff03", textAlign:"center", whiteSpace:"nowrap" },
  td:{ padding:"5px 8px", textAlign:"center", borderBottom:"1px solid #ffffff08", verticalAlign:"middle" },
  cellBadge:{ display:"inline-flex", alignItems:"center", gap:4, border:"1px solid", borderRadius:6, padding:"3px 7px", fontWeight:600, fontSize:11, whiteSpace:"nowrap" },
  cellDash:{ color:"#2a2a2a" },
  stIcon:{ fontSize:10, marginLeft:2 },

  // Approve
  approveSection:{ fontSize:13, fontWeight:700, color:"#aaa", marginBottom:10, textTransform:"uppercase", letterSpacing:1 },
  approveGrid:{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))", gap:14 },
  approveCard:{ border:"1.5px solid", borderRadius:14, overflow:"hidden", background:"#ffffff06" },
  approveTop:{ padding:"10px 14px", display:"flex", justifyContent:"space-between", alignItems:"center", color:"#fff", fontWeight:700, fontSize:14 },
  approveDay:{ fontSize:11, fontWeight:400, opacity:0.85 },
  approveBody:{ padding:12, display:"flex", flexDirection:"column", gap:10 },
  approveEmp:{ fontSize:14 },
  approveActions:{ display:"flex", gap:8 },
  approveBtn:{ flex:1, padding:"7px 0", borderRadius:8, border:"none", background:"#00C896", color:"#fff", fontWeight:700, fontSize:12, cursor:"pointer", fontFamily:"inherit" },
  rejectBtn:{ flex:1, padding:"7px 0", borderRadius:8, border:"1px solid #ff444460", background:"transparent", color:"#ff8888", fontWeight:700, fontSize:12, cursor:"pointer", fontFamily:"inherit" },

  // Guide
  guideBox:{ background:"#ffffff08", border:"1px solid #ffffff12", borderRadius:14, padding:20 },
  guideStep:{ display:"flex", gap:14, marginBottom:18, alignItems:"flex-start" },
  guideNum:{ width:30, height:30, borderRadius:"50%", background:"#FF6B35", color:"#fff", fontWeight:800, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, fontSize:14 },
  guideTitle:{ fontWeight:700, marginBottom:4 },
  guideBody:{ fontSize:13, color:"#aaa", lineHeight:1.6 },
  guideNote:{ background:"#FFB80015", border:"1px solid #FFB80040", borderRadius:8, padding:"10px 14px", fontSize:12, color:"#FFB800", marginTop:8 },
  cardTitle:{ fontSize:13, fontWeight:700, color:"#aaa", textTransform:"uppercase", letterSpacing:1, marginBottom:12 },

  // Shared
  input:{ background:"#ffffff0a", border:"1px solid #ffffff20", borderRadius:8, padding:"8px 10px", color:"#F0EDE8", fontSize:14, fontFamily:"inherit", outline:"none" },
  addRow:{ display:"flex", gap:8, marginBottom:12, flexWrap:"wrap" },
  addBtn:{ width:36, height:36, borderRadius:8, border:"none", background:"#FF6B35", color:"#fff", fontSize:22, cursor:"pointer", fontWeight:700, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"inherit" },
  empList:{ display:"flex", flexDirection:"column", gap:6 },
  empRow:{ display:"flex", alignItems:"center", gap:8, padding:"6px 10px", borderRadius:8, background:"#ffffff06", border:"1px solid #ffffff10" },
  empAvatar:{ width:30, height:30, borderRadius:"50%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:800, flexShrink:0 },
  empName:{ flex:1, fontSize:14 },
  empRole:{ fontSize:11, color:"#888", background:"#ffffff0a", borderRadius:4, padding:"1px 6px" },
  removeBtn:{ background:"none", border:"none", color:"#ff4444", cursor:"pointer", fontSize:18, lineHeight:1, padding:2, fontFamily:"inherit" },
  select:{ width:"100%", background:"#ffffff0a", border:"1px solid #ffffff20", borderRadius:8, padding:"7px 10px", color:"#F0EDE8", fontSize:13, fontFamily:"inherit", outline:"none", cursor:"pointer" },
  empty:{ color:"#444", fontSize:14, textAlign:"center", padding:"40px 0" },
  toast:{ position:"fixed", bottom:28, left:"50%", transform:"translateX(-50%)", color:"#fff", padding:"10px 24px", borderRadius:50, fontSize:14, fontWeight:700, zIndex:100, boxShadow:"0 4px 24px #0008", whiteSpace:"nowrap" },
};