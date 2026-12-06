"""Pruebas automatizadas (pytest). Usa PostgreSQL, igual que producción."""

from .base import *  # noqa: F403

DEBUG = False
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # solo para acelerar pruebas
