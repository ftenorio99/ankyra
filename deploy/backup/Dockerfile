# Serviço de cópias do Ankyra (SPEC-92): pg_dump do Postgres 18 + restic, agendado pelo crond do BusyBox.
# A base é a mesma imagem do banco, então no servidor as camadas são compartilhadas.
FROM restic/restic:0.20.0 AS restic

FROM postgres:18-alpine
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY backup.sh restore.sh entrypoint.sh /usr/local/bin/
COPY crontab /etc/crontabs/root
RUN chmod 0755 /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/entrypoint.sh
ENV TZ=America/Sao_Paulo
ENTRYPOINT ["entrypoint.sh"]
CMD ["crond", "-f", "-l", "6"]
