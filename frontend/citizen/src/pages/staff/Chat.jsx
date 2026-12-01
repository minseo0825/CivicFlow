import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import StaffModal from '../../components/staff/StaffModal'
import Avatar from '../../components/staff/Avatar'
import ChatAddPeopleModal from '../../components/staff/ChatAddPeopleModal'
import ChatMembersModal from '../../components/staff/ChatMembersModal'
import { ROLE_LABEL } from '../../components/staff/PeoplePicker'
import { useAuth } from '../../contexts/AuthContext'
import { apiFetch, describeError } from '../../utils/staffApi'

const POLL_MS = 3000
const LAST_ROOM_KEY = 'civicflow_chat_room'

// 목록이 바뀌었는지 비교해, 같으면 이전 상태를 유지한다 (불필요한 화면 갱신·깜빡임 방지)
const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// '오전 9:12' 형식의 시각
function timeStr(iso) {
  const d = new Date(iso)
  const h = d.getHours()
  const m = String(d.getMinutes()).padStart(2, '0')
  return (h >= 12 ? `오후 ${h === 12 ? 12 : h - 12}` : `오전 ${h === 0 ? 12 : h}`) + ':' + m
}

// 날짜 구분선용 '2026년 11월 16일'
function dayLabel(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`
}

// 방 목록에 표시하는 시각: 오늘이면 시각, 아니면 월/일
function listTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  return d.toDateString() === now.toDateString() ? timeStr(iso) : `${d.getMonth() + 1}/${d.getDate()}`
}

// 방 이름: 이름이 있으면 이름, 없으면(1:1) 상대방 이름
function roomTitle(room, meId) {
  if (room.name) return room.name
  const others = room.members.filter((m) => m.id !== meId).map((m) => m.username)
  return others.length ? others.join(', ') : '대화 상대 없음'
}

function MsgBubble({ msg, mine, onNameClick }) {
  return (
    <div className={`chat-msg${mine ? ' me' : ''}`}>
      <Avatar name={msg.sender_name} src={msg.sender_photo} size={32} />
      <div className="chat-bubble-wrap">
        <div className="chat-name" onClick={() => onNameClick(msg)} style={{ cursor: 'pointer' }}>{msg.sender_name || '알 수 없음'}</div>
        <div className={`chat-bubble ${mine ? 'me' : 'other'}`} style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
        <div className="chat-time">{timeStr(msg.created_at)}</div>
      </div>
    </div>
  )
}

export default function Chat() {
  const { user } = useAuth()
  const meId = user?.id
  const [rooms, setRooms] = useState(null)
  const [roomsError, setRoomsError] = useState('')
  const [activeId, setActiveId] = useState(() => {
    try { return Number(sessionStorage.getItem(LAST_ROOM_KEY)) || null } catch (e) { return null }
  })
  const [msgs, setMsgs] = useState({ roomId: null, list: [], hasMore: false, loading: false, error: '' })
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [profileMember, setProfileMember] = useState(null)
  const [notice, setNotice] = useState('')
  const [me, setMe] = useState({ loaded: false, deptId: null, deptName: '' })
  const listRef = useRef(null)
  const stickRef = useRef(true)
  const msgsRef = useRef(msgs)
  const readSent = useRef({})
  const prependRef = useRef(null)
  msgsRef.current = msgs

  const selectRoom = (id) => {
    setActiveId(id)
    stickRef.current = true
    setSendError('')
    try { if (id) sessionStorage.setItem(LAST_ROOM_KEY, String(id)); else sessionStorage.removeItem(LAST_ROOM_KEY) } catch (e) { /* 저장소 사용 불가 */ }
  }

  // 내 부서 정보 (프로필 표시와 채팅 사용 가능 여부 확인)
  useEffect(() => {
    apiFetch('/profile')
      .then((p) => setMe({ loaded: true, deptId: p.department_id, deptName: p.dept_name || '' }))
      .catch(() => setMe({ loaded: true, deptId: undefined, deptName: '' }))
  }, [])

  // 채팅방 목록: 3초마다 자동 갱신 (내용이 같으면 상태를 바꾸지 않는다)
  const loadRooms = useCallback(async () => {
    try {
      const data = await apiFetch('/chat/rooms')
      setRooms((prev) => (sameData(prev, data) ? prev : data))
      setRoomsError('')
    } catch (e) {
      setRoomsError(describeError(e))
    }
  }, [])

  useEffect(() => {
    loadRooms()
    const timer = setInterval(() => { if (!document.hidden) loadRooms() }, POLL_MS)
    const onVisible = () => { if (!document.hidden) loadRooms() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [loadRooms])

  // 선택한 방이 없거나 더 이상 참여 중이 아니면 첫 번째 방을 선택한다
  useEffect(() => {
    if (rooms === null) return
    if (activeId && rooms.some((r) => r.id === activeId)) return
    selectRoom(rooms.length ? rooms[0].id : null)
  }, [rooms]) // eslint-disable-line react-hooks/exhaustive-deps

  // 방을 바꾸면 최근 메시지를 불러온다
  useEffect(() => {
    if (!activeId) { setMsgs({ roomId: null, list: [], hasMore: false, loading: false, error: '' }); return undefined }
    let cancelled = false
    setMsgs({ roomId: activeId, list: [], hasMore: false, loading: true, error: '' })
    apiFetch(`/chat/rooms/${activeId}/messages`)
      .then((data) => {
        if (cancelled) return
        stickRef.current = true
        setMsgs({ roomId: activeId, list: data.messages, hasMore: data.has_more, loading: false, error: '' })
      })
      .catch((e) => { if (!cancelled) setMsgs({ roomId: activeId, list: [], hasMore: false, loading: false, error: describeError(e) }) })
    return () => { cancelled = true }
  }, [activeId])

  // 새 메시지를 목록 끝에 덧붙인다 (이미 있는 번호는 무시)
  const appendMessages = useCallback((incoming) => {
    setMsgs((prev) => {
      const known = new Set(prev.list.map((m) => m.id))
      const fresh = incoming.filter((m) => !known.has(m.id))
      return fresh.length ? { ...prev, list: [...prev.list, ...fresh] } : prev
    })
  }, [])

  // 열려 있는 방의 새 메시지: 3초마다 마지막 번호 이후 것만 가져온다
  useEffect(() => {
    if (!activeId) return undefined
    const poll = async () => {
      const cur = msgsRef.current
      if (document.hidden || cur.roomId !== activeId || cur.loading || cur.error) return
      const lastId = cur.list.length ? cur.list[cur.list.length - 1].id : 0
      try {
        const data = await apiFetch(`/chat/rooms/${activeId}/messages?after_id=${lastId}`)
        if (data.messages.length) appendMessages(data.messages)
      } catch (e) {
        if (e.status === 403) loadRooms()
      }
    }
    const timer = setInterval(poll, POLL_MS)
    const onVisible = () => { if (!document.hidden) poll() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [activeId, appendMessages, loadRooms])

  // 스크롤: 맨 아래에 있을 때만 새 메시지를 따라가고, 위로 올려 읽는 중이면 위치를 유지한다
  const onScroll = () => {
    const el = listRef.current
    if (!el) return
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    if (prependRef.current !== null) {
      el.scrollTop = el.scrollHeight - prependRef.current
      prependRef.current = null
    } else if (stickRef.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [msgs.list, msgs.roomId, msgs.loading])

  // 이전 대화 더 보기 (스크롤 위치 유지)
  const loadOlder = async () => {
    const cur = msgsRef.current
    if (!cur.list.length) return
    try {
      const data = await apiFetch(`/chat/rooms/${activeId}/messages?before_id=${cur.list[0].id}`)
      prependRef.current = listRef.current ? listRef.current.scrollHeight - listRef.current.scrollTop : null
      setMsgs((prev) => ({ ...prev, list: [...data.messages, ...prev.list], hasMore: data.has_more }))
    } catch (e) {
      setSendError(describeError(e))
    }
  }

  // 읽음 처리: 열려 있는 방의 마지막 메시지 번호를 서버에 알린다
  useEffect(() => {
    if (!activeId || msgs.roomId !== activeId || !msgs.list.length || document.hidden) return
    const lastId = msgs.list[msgs.list.length - 1].id
    if ((readSent.current[activeId] || 0) >= lastId) return
    readSent.current[activeId] = lastId
    apiFetch(`/chat/rooms/${activeId}/read`, { method: 'POST', body: JSON.stringify({ message_id: lastId }) })
      .then(loadRooms)
      .catch(() => { readSent.current[activeId] = 0 })
  }, [msgs, activeId, loadRooms])

  const send = async () => {
    const text = input.trim()
    if (!text || !activeId || sending) return
    setSending(true)
    setSendError('')
    try {
      const res = await apiFetch(`/chat/rooms/${activeId}/messages`, { method: 'POST', body: JSON.stringify({ content: text }) })
      setInput('')
      stickRef.current = true
      appendMessages([res.data])
      loadRooms()
    } catch (e) {
      setSendError(`메시지를 보내지 못했습니다. ${describeError(e)}`)
    } finally {
      setSending(false)
    }
  }

  const handleAddDone = async (roomId, message) => {
    setAddOpen(false)
    setNotice(message || '')
    await loadRooms()
    selectRoom(roomId)
    setTimeout(() => setNotice(''), 4000)
  }

  const activeRoom = rooms ? rooms.find((r) => r.id === activeId) || null : null
  const channels = (rooms || []).filter((r) => r.kind === 'channel')
  const dms = (rooms || []).filter((r) => r.kind === 'dm')
  const noDept = me.loaded && !me.deptId
  const title = activeRoom ? (activeRoom.kind === 'channel' ? '# ' : '') + roomTitle(activeRoom, meId) : '팀 채팅'

  const preview = (room) => {
    if (!room.last_message) return '아직 메시지가 없습니다'
    const sender = room.last_message.sender_id === meId ? '나' : (room.members.find((m) => m.id === room.last_message.sender_id) || {}).username
    return room.kind === 'channel' && sender ? `${sender}: ${room.last_message.content}` : room.last_message.content
  }

  const renderRoomItem = (room) => {
    const active = room.id === activeId
    const unread = active ? 0 : room.unread_count
    const other = room.members.find((m) => m.id !== meId)
    return (
      <div key={room.id} className={`chat-ch-item${active ? ' active' : ''}`} onClick={() => selectRoom(room.id)}>
        {room.kind === 'channel'
          ? <span style={{ color: '#9ca3af', alignSelf: 'flex-start', marginTop: 1 }}>#</span>
          : <Avatar name={other ? other.username : '?'} src={other ? other.profile_image_url : null} size={26} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{roomTitle(room, meId)}</span>
            {room.last_message && <span style={{ fontSize: 10, fontWeight: 400, color: '#9ca3af', flexShrink: 0 }}>{listTime(room.last_message.created_at)}</span>}
            {unread > 0 && (
              <span style={{ background: '#e23b45', color: '#fff', fontSize: 10, fontWeight: 800, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxSizing: 'border-box' }}>
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, fontWeight: 400, color: '#9ca3af', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{preview(room)}</div>
        </div>
      </div>
    )
  }

  const profileData = profileMember && activeRoom
    ? (activeRoom.members.find((m) => m.id === profileMember.sender_id) || { id: profileMember.sender_id, username: profileMember.sender_name, email: '', role: profileMember.sender_role, profile_image_url: profileMember.sender_photo })
    : null

  let lastDay = ''
  return (
    <div className="s-page active">
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-.5px', marginBottom: 4 }}>팀 채팅</div>
      <div style={{ fontSize: 13, color: '#778090', marginBottom: 20 }}>
        팀원들과 실시간으로 소통하세요.
        {roomsError && <span style={{ color: '#e23b45', marginLeft: 10 }}>연결이 불안정합니다. 자동으로 다시 시도합니다.</span>}
        {notice && <span style={{ color: '#15803d', marginLeft: 10 }}>{notice}</span>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 16, height: 'calc(100vh - 200px)', minHeight: 500 }}>
        {/* 채널/DM 목록 */}
        <div className="s-card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '14px 16px', fontSize: 12, fontWeight: 800, color: '#778090', borderBottom: '1px solid #f0f2f5', letterSpacing: '.5px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>채널</span>
            <button
              onClick={() => setAddOpen(true)}
              disabled={noDept}
              title={noDept ? '소속 부서가 없는 계정은 사용할 수 없습니다.' : undefined}
              style={{ background: '#1555a4', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontWeight: 700, cursor: noDept ? 'not-allowed' : 'pointer', opacity: noDept ? 0.5 : 1 }}
            >
              + 사람 추가
            </button>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {rooms === null ? (
              <div style={{ padding: '12px 16px', fontSize: 12, color: '#9ca3af' }}>불러오는 중...</div>
            ) : channels.length === 0 ? (
              <div style={{ padding: '10px 16px', fontSize: 12, color: '#b0b8c4' }}>참여 중인 채널이 없습니다.</div>
            ) : channels.map(renderRoomItem)}
            <div style={{ padding: '14px 16px', fontSize: 12, fontWeight: 800, color: '#778090', borderBottom: '1px solid #f0f2f5', letterSpacing: '.5px', marginTop: 8 }}>다이렉트 메시지</div>
            {rooms !== null && dms.length === 0 ? (
              <div style={{ padding: '10px 16px', fontSize: 12, color: '#b0b8c4' }}>진행 중인 1:1 대화가 없습니다.</div>
            ) : dms.map(renderRoomItem)}
          </div>
        </div>

        {/* 채팅창 */}
        <div className="s-card" style={{ padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid #f0f2f5', fontSize: 14, fontWeight: 800, color: '#172238', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
            {activeRoom && (
              <button
                onClick={() => setMembersOpen(true)}
                style={{ flexShrink: 0, background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 6, padding: '4px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                참여자 {activeRoom.members.length}명
              </button>
            )}
          </div>
          <div ref={listRef} onScroll={onScroll} style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {!activeRoom ? (
              <div style={{ textAlign: 'center', color: '#9ca3af', fontSize: 13, marginTop: 40 }}>
                {noDept ? '소속 부서가 지정되지 않은 계정은 팀 채팅을 사용할 수 없습니다.' : rooms === null ? '불러오는 중...' : (<>참여 중인 채팅방이 없습니다.<br /><span style={{ fontSize: 12 }}>왼쪽 위 + 사람 추가로 대화를 시작해보세요.</span></>)}
              </div>
            ) : msgs.loading ? (
              <div style={{ textAlign: 'center', color: '#9ca3af', fontSize: 13, marginTop: 40 }}>불러오는 중...</div>
            ) : msgs.error ? (
              <div style={{ textAlign: 'center', color: '#e23b45', fontSize: 13, marginTop: 40 }}>메시지를 불러오지 못했습니다. {msgs.error}</div>
            ) : msgs.list.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#9ca3af', fontSize: 13, marginTop: 40 }}>아직 메시지가 없습니다.<br /><span style={{ fontSize: 12 }}>첫 메시지를 보내보세요.</span></div>
            ) : (
              <>
                {msgs.hasMore && (
                  <div style={{ textAlign: 'center' }}>
                    <button onClick={loadOlder} style={{ background: 'none', border: 'none', color: '#1555a4', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>이전 대화 더 보기</button>
                  </div>
                )}
                {msgs.list.map((m) => {
                  const label = dayLabel(m.created_at)
                  const divider = label !== lastDay
                  lastDay = label
                  return (
                    <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {divider && <div className="chat-date-divider">{label}</div>}
                      <MsgBubble msg={m} mine={m.sender_id === meId} onNameClick={setProfileMember} />
                    </div>
                  )
                })}
              </>
            )}
          </div>
          {sendError && <div style={{ padding: '6px 20px 0', fontSize: 12, color: '#e23b45' }}>{sendError}</div>}
          <div style={{ padding: '12px 16px', borderTop: '1px solid #f0f2f5', display: 'flex', gap: 8 }}>
            <input
              type="text"
              value={input}
              maxLength={2000}
              disabled={!activeRoom}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
              placeholder={activeRoom ? '메시지를 입력하세요...' : '채팅방을 선택해주세요'}
              style={{ flex: 1, padding: '9px 14px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13, fontFamily: 'inherit', outline: 'none', color: '#374151' }}
            />
            <button
              onClick={send}
              disabled={!activeRoom || sending || !input.trim()}
              style={{ background: '#1555a4', color: '#fff', border: 'none', padding: '9px 18px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', opacity: !activeRoom || sending || !input.trim() ? 0.55 : 1 }}
            >
              전송
            </button>
          </div>
        </div>
      </div>

      {/* 프로필 모달 */}
      {profileData && (
        <StaffModal title="프로필" onClose={() => setProfileMember(null)} footer={null}>
          <div style={{ textAlign: 'center', padding: '20px 0', minWidth: 300 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <Avatar name={profileData.username} src={profileData.profile_image_url} size={80} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8, color: '#172238' }}>{profileData.username}</div>
            <div style={{ fontSize: 13, color: '#778090', marginBottom: 20 }}>
              {ROLE_LABEL[profileData.role] || profileData.role}{me.deptName ? ` · ${me.deptName}` : ''}
            </div>
            {profileData.email && (
              <div style={{ background: '#f7f8fa', borderRadius: '8px', padding: '16px', textAlign: 'left', marginTop: 20 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#778090' }}>연락처 정보</div>
                <div style={{ fontSize: 13 }}>이메일 {profileData.email}</div>
              </div>
            )}
          </div>
        </StaffModal>
      )}

      {addOpen && (
        <ChatAddPeopleModal currentRoom={activeRoom} onClose={() => setAddOpen(false)} onDone={handleAddDone} />
      )}

      {membersOpen && activeRoom && (
        <ChatMembersModal
          room={activeRoom}
          title={title}
          meId={meId}
          onClose={() => setMembersOpen(false)}
          onRenamed={loadRooms}
          onLeft={async () => { setMembersOpen(false); selectRoom(null); await loadRooms() }}
        />
      )}
    </div>
  )
}
