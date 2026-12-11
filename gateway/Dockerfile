# Der gateway: einziger Dienst mit einem Port nach aussen.
# nginx liefert die Seite aus web-ui/ aus und leitet später /api/ an den
# chat-service weiter. Es gibt keinen Build-Schritt: Die Dateien der Seite
# werden so kopiert, wie sie im Repo liegen.
#
# Build-Kontext ist die Wurzel des Repos (siehe docker-compose.yml), darum
# beginnen die Pfade mit gateway/ und web-ui/.
FROM nginx:1.27-alpine

# Ersetzt die Standard-Konfiguration von nginx durch unsere.
COPY gateway/nginx.conf /etc/nginx/conf.d/default.conf

# Nur die Dateien, die der Browser braucht. Tests und package.json gehören
# nicht ins Image.
COPY web-ui/index.html /usr/share/nginx/html/index.html
