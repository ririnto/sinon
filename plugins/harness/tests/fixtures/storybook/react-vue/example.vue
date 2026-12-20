<script setup lang="ts">
defineProps<{ label: string; count?: number }>();
</script>

<template><span>{{ label }} {{ count?.toFixed(0) }}</span></template>
