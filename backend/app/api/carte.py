"""Carte des points de service financiers (caisses populaires et banques), par département et par commune."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import ESPACE_UIF, exiger
from app.db import get_session
from app.models import Utilisateur
from app.services.carte import resume_carte

router = APIRouter(prefix="/api", tags=["carte"])
lecture = exiger(*ESPACE_UIF)


@router.get("/carte")
def carte(session: Session = Depends(get_session), u: Utilisateur = Depends(lecture)) -> dict:
    return resume_carte(session)
