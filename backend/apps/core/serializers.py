from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import Empresa


class UsuarioActualSerializer(serializers.ModelSerializer):
    roles = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = ["id", "username", "first_name", "last_name", "email", "roles", "is_superuser"]

    def get_roles(self, obj):
        return list(obj.groups.values_list("name", flat=True))


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class EmpresaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Empresa
        fields = ["id", "codigo", "nombre", "tipo_persona", "responsable_iva", "activo"]
