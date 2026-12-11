# Der gateway: nginx liefert die Oberfläche aus und leitet /api an den
# chat-service weiter. Er ist der einzige Dienst mit offenem Port.
#
# Der Build-Kontext ist die Wurzel des Repos (siehe docker-compose.yml),
# darum beginnen die Pfade mit gateway/ und web-ui/.
# Einen Build-Schritt gibt es nicht: Die Oberfläche besteht aus fertigen
# Dateien, die der Browser direkt lädt.
FROM nginx:1.27-alpine

COPY gateway/nginx.conf /etc/nginx/conf.d/default.conf

# Nur was der Browser braucht. Tests, package.json und node_modules gehören
# nicht ins Image, sie werden nur im Test-Container gebraucht.
COPY web-ui/index.html web-ui/style.css /usr/share/nginx/html/
COPY web-ui/js /usr/share/nginx/html/js
