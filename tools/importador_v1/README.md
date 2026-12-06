# Importador v1 (referencia)

Primer importador de los Excel, hecho antes de este proyecto (`importar_excel.py` + `schema.sql`, SQLite).
**No forma parte de la plataforma**: se guarda como referencia de las reglas de limpieza ya descubiertas
(bancos, fechas en texto, separación cliente/referencia, alias de clientes, filas TOTAL MES).
La migración definitiva se implementa como comando de Django en la etapa 8 (ver docs/DATA_MIGRATION.md),
reutilizando estas reglas y escribiendo en los modelos de Django.
