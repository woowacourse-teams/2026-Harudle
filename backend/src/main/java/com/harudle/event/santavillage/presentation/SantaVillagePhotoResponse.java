package com.harudle.event.santavillage.presentation;

import java.net.URI;
import java.time.Instant;

record SantaVillagePhotoResponse(URI imageUrl, Instant expiresAt) {
}
