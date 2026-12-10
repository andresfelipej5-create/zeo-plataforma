from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import Empresa


class UsuarioActualSerializer(serializers.ModelSerializer):
    roles = serializers.SerializerMethodField()
    permisos = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = ["id", "username", "first_name", "last_name", "email", "roles", "permisos", "is_superuser"]

    def get_roles(self, obj):
        return list(obj.groups.values_list("name", flat=True))

    def get_permisos(self, obj):
        """Permisos 'app.accion_modelo' para que el frontend oculte botones. La API los vuelve a validar."""
        return sorted(obj.get_all_permissions())


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class EmpresaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Empresa
        fields = ["id", "codigo", "nombre", "tipo_persona", "responsable_iva", "activo"]
