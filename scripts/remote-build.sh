#!/usr/bin/env bash
set -euo pipefail

TAG="${1:?tag is required}"
REGISTRY_ID="${2:?registry id is required}"
IMAGE_NAME="${3:?image name is required}"
IMAGE="cr.yandex/${REGISTRY_ID}/${IMAGE_NAME}:${TAG}"

rm -rf /root/build
mkdir -p /root/build
tar -xzf /root/app.tgz -C /root/build
cd /root/build

DOCKER_BUILDKIT=0 docker build -t "$IMAGE" .
docker push "$IMAGE"

echo "PUSHED $IMAGE"
