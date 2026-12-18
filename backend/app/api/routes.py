from fastapi import APIRouter, WebSocket
from app.api.ai import ai_router
from app.api.auth import auth
from app.api.competitions import competitions, questions
from app.api.orgs import organizations, platform
from app.api.sessions import handle_session_socket, participants, sessions

api = APIRouter()


@api.websocket("/ws/v1/sessions/{session_id}")
async def session_socket_api(
    websocket: WebSocket,
    session_id: str,
    ticket: str | None = None,
    participant_token: str | None = None,
    since_seq: int = 0,
):
    await handle_session_socket(websocket, session_id, ticket=ticket, participant_token=participant_token, since_seq=since_seq)


api.include_router(auth)
api.include_router(platform)
api.include_router(organizations)
api.include_router(competitions)
api.include_router(questions)
api.include_router(participants)
api.include_router(sessions)
api.include_router(ai_router)





  