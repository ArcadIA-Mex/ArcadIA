import { db, isPostgres, withTransaction } from '../db/runtime'
import type { JWTPayload } from '../utils/jwt'

export class ChatRequestError extends Error {
  constructor(message: string, readonly status: 400 | 404) { super(message) }
}

const CHAT_PAGE_SIZE = 25
export const CHAT_MESSAGE_LIMIT = 100

function metadata(row: any) {
  return {id:row.id, ...JSON.parse(row.metadata_json), updatedAt:row.updated_at}
}

function decode(row: any) {
  return {...metadata(row), messages:JSON.parse(row.messages_json)}
}

export async function listChats(user: JWTPayload, offset: number) {
  const rows = await db.query('SELECT id, metadata_json, updated_at FROM chat_conversations WHERE user_id = ? AND school_id = ? ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?').all(user.sub,user.schoolId,CHAT_PAGE_SIZE + 1,offset)
  const hasMore = rows.length > CHAT_PAGE_SIZE
  const items = rows.slice(0,CHAT_PAGE_SIZE).map(metadata)
  return {items,nextOffset:hasMore ? offset + items.length : null}
}

export async function getChat(user: JWTPayload, id: string) {
  const row = await db.query('SELECT * FROM chat_conversations WHERE id = ? AND user_id = ? AND school_id = ?').get(id,user.sub,user.schoolId)
  return row ? decode(row) : null
}

export async function getChatByContext(user: JWTPayload, contextKey: string) {
  const query = `SELECT id, metadata_json, updated_at FROM chat_conversations WHERE user_id = ? AND school_id = ? AND context_key = ? ORDER BY updated_at DESC, id DESC LIMIT 1`
  const row = await db.query(query).get(user.sub,user.schoolId,contextKey)
  return row ? metadata(row) : null
}

/** Verify ownership before generation, and restore context from the account. */
export async function restoreChat(body: any, user: JWTPayload) {
  if (body.chatId === undefined) return
  if (typeof body.chatId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.chatId)) throw new ChatRequestError('Conversación inválida',400)
  for (const key of ['subject','sectionId','book','classId','topic','contextKey']) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > 500)) throw new ChatRequestError('Contexto de conversación inválido',400)
  }
  const row = await db.query('SELECT * FROM chat_conversations WHERE id = ?').get(body.chatId)
  if (!row) return
  if (row.user_id !== user.sub || row.school_id !== user.schoolId) throw new ChatRequestError('Conversación no encontrada',404)
  const chat = decode(row)
  body.conversation = chat.messages.slice(-6).map((m:any)=>({role:m.role,text:m.text.slice(0,6000)}))
  for (const key of ['classId','topic','contextKey']) body[key] = chat[key] || undefined
  for (const key of ['subject','book']) if (body[key] === undefined) body[key] = chat[key] || undefined
  // The section may be changed while a conversation is open. Keep the stored
  // value as the default, but honor an explicit sectionId (including empty).
  if (body.sectionId === undefined) body.sectionId = chat.sectionId || undefined
}

/** Append the complete exchange atomically, before returning the generated answer. */
export async function saveChat(body: any, user: JWTPayload, result: any) {
  if (!body.chatId) return undefined
  return withTransaction(async()=>{
    const requestedMetadata = {title:body.prompt.slice(0,70),agent:body.agent,contextKey:body.contextKey,subject:body.subject ?? '',sectionId:body.sectionId,book:typeof body.book === 'string' ? body.book.slice(0,500) : undefined,classId:body.classId,topic:typeof body.topic === 'string' ? body.topic.slice(0,300) : undefined}
    await db.run(`INSERT INTO chat_conversations (id,user_id,school_id,metadata_json,context_key,messages_json,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING`,[body.chatId,user.sub,user.schoolId,JSON.stringify(requestedMetadata),body.contextKey ?? null,'[]',Date.now()])
    const row = await db.query(`SELECT * FROM chat_conversations WHERE id = ?${isPostgres ? ' FOR UPDATE' : ''}`).get(body.chatId)
    if (row.user_id !== user.sub || row.school_id !== user.schoolId) throw new ChatRequestError('Conversación no encontrada',404)
    const previous = decode(row)
    const metadata = {...requestedMetadata,title:previous.title ?? requestedMetadata.title}
    const chat = {...previous, ...metadata}
    chat.messages.push({role:'user',text:body.prompt},{role:'assistant',text:String(result.respuesta ?? ''),sources:result.fuentes ?? (result.fuente ? [result.fuente] : [])})
    if (chat.messages.length > CHAT_MESSAGE_LIMIT) chat.messages = chat.messages.slice(-CHAT_MESSAGE_LIMIT)
    chat.updatedAt = Date.now()
    await db.run('UPDATE chat_conversations SET metadata_json = ?, context_key = ?, messages_json = ?, updated_at = ? WHERE id = ? AND user_id = ? AND school_id = ?',[JSON.stringify(metadata),body.contextKey ?? null,JSON.stringify(chat.messages),chat.updatedAt,body.chatId,user.sub,user.schoolId])
    return chat
  })
}

/**
 * The assistant's version of saveChat. Each message carries the turn it belongs to; the
 * assistant_actions table, not this text, is the record of what was created.
 */
export async function appendAssistantExchange(user: JWTPayload, chatId: string, exchange: {
  prompt: string; reply: string; turnId: string; classId: string | null
  /** The student assistant's chip: what the chat is about now. */
  meta?: { subject?: string; sectionId?: string; contextKey?: string }
}) {
  return withTransaction(async()=>{
    const requestedMetadata = {title:exchange.prompt.slice(0,70),agent:'asistente',classId:exchange.classId ?? undefined,...(exchange.meta ?? {})}
    await db.run(`INSERT INTO chat_conversations (id,user_id,school_id,metadata_json,context_key,messages_json,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING`,[chatId,user.sub,user.schoolId,JSON.stringify(requestedMetadata),exchange.meta?.contextKey ?? null,'[]',Date.now()])
    const row = await db.query(`SELECT * FROM chat_conversations WHERE id = ?${isPostgres ? ' FOR UPDATE' : ''}`).get(chatId)
    if (row.user_id !== user.sub || row.school_id !== user.schoolId) throw new ChatRequestError('Conversación no encontrada',404)
    const previous = decode(row)
    const metadata = {...requestedMetadata,title:previous.title ?? requestedMetadata.title}
    let messages = [...previous.messages,{role:'user',text:exchange.prompt,turnId:exchange.turnId},{role:'assistant',text:exchange.reply,sources:[],turnId:exchange.turnId}]
    if (messages.length > CHAT_MESSAGE_LIMIT) messages = messages.slice(-CHAT_MESSAGE_LIMIT)
    await db.run('UPDATE chat_conversations SET metadata_json = ?, messages_json = ?, updated_at = ? WHERE id = ? AND user_id = ? AND school_id = ?',[JSON.stringify(metadata),JSON.stringify(messages),Date.now(),chatId,user.sub,user.schoolId])
  })
}

/**
 * Replaces the assistant line of a turn once its answer is ready, so the conversation the
 * next turn sees holds the answer instead of "working on it".
 */
export async function setAssistantReply(user: JWTPayload, chatId: string, turnId: string, reply: string) {
  return withTransaction(async()=>{
    const row = await db.query(`SELECT * FROM chat_conversations WHERE id = ? AND user_id = ? AND school_id = ?${isPostgres ? ' FOR UPDATE' : ''}`).get(chatId,user.sub,user.schoolId)
    if (!row) return
    const messages = decode(row).messages.map((m:any)=>m.role === 'assistant' && m.turnId === turnId ? {...m,text:reply} : m)
    await db.run('UPDATE chat_conversations SET messages_json = ? WHERE id = ? AND user_id = ? AND school_id = ?',[JSON.stringify(messages),chatId,user.sub,user.schoolId])
  })
}
