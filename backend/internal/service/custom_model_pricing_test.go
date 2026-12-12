//go:build unit

package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type customPricingSettingRepoStub struct {
	values map[string]string
}

func (s *customPricingSettingRepoStub) Get(ctx context.Context, key string) (*Setting, error) {
	panic("unexpected Get call")
}

func (s *customPricingSettingRepoStub) GetValue(ctx context.Context, key string) (string, error) {
	if s.values == nil {
		return "", nil
	}
	return s.values[key], nil
}

func (s *customPricingSettingRepoStub) Set(ctx context.Context, key, value string) error {
	panic("unexpected Set call")
}

func (s *customPricingSettingRepoStub) GetMultiple(ctx context.Context, keys []string) (map[string]string, error) {
	out := make(map[string]string, len(keys))
	for _, key := range keys {
		if v, ok := s.values[key]; ok {
			out[key] = v
		}
	}
	return out, nil
}

func (s *customPricingSettingRepoStub) SetMultiple(ctx context.Context, settings map[string]string) error {
	if s.values == nil {
		s.values = make(map[string]string)
	}
	for k, v := range settings {
		s.values[k] = v
	}
	return nil
}

func (s *customPricingSettingRepoStub) GetAll(ctx context.Context) (map[string]string, error) {
	out := make(map[string]string, len(s.values))
	for k, v := range s.values {
		out[k] = v
	}
	return out, nil
}

func (s *customPricingSettingRepoStub) Delete(ctx context.Context, key string) error {
	delete(s.values, key)
	return nil
}

func newBillingWithCustomPricing(t *testing.T, customJSON string, enabled bool) *BillingService {
	t.Helper()
	dir := t.TempDir()
	customPath := filepath.Join(dir, "custom.json")
	require.NoError(t, os.WriteFile(customPath, []byte(customJSON), 0o644))

	pricingSvc := &PricingService{
		cfg: &config.Config{},
		pricingData: map[string]*LiteLLMModelPricing{
			"deepseek-v4-flash": {
				InputCostPerToken:       9.9e-6, // deliberately different from custom/official
				OutputCostPerToken:      9.9e-6,
				CacheReadInputTokenCost: 9.9e-6,
			},
		},
		customModelPricingData: make(map[string]*LiteLLMModelPricing),
	}
	pricingSvc.cfg.Pricing.CustomFile = customPath
	require.NoError(t, pricingSvc.loadCustomModelPricingFile())

	bs := NewBillingService(&config.Config{}, pricingSvc)
	repo := &customPricingSettingRepoStub{values: map[string]string{}}
	if enabled {
		repo.values[SettingKeyCustomModelPricingEnabled] = "true"
	}
	bs.SetSettingService(NewSettingService(repo, &config.Config{}))
	return bs
}

const customDeepSeekFlashJSON = `{
  "deepseek-v4-flash": {
    "litellm_provider": "deepseek",
    "mode": "chat",
    "input_cost_per_token": 2e-06,
    "output_cost_per_token": 8e-06,
    "cache_read_input_token_cost": 4e-08,
    "off_peak_pricing": {
      "input_cost_per_token": 1e-06,
      "output_cost_per_token": 4e-06,
      "cache_read_input_token_cost": 2e-08
    }
  }
}`

func TestSettingService_IsCustomModelPricingEnabled_DefaultOff(t *testing.T) {
	svc := NewSettingService(&customPricingSettingRepoStub{values: map[string]string{}}, &config.Config{})
	require.False(t, svc.IsCustomModelPricingEnabled(context.Background()))

	svc = NewSettingService(&customPricingSettingRepoStub{values: map[string]string{
		SettingKeyCustomModelPricingEnabled: "true",
	}}, &config.Config{})
	require.True(t, svc.IsCustomModelPricingEnabled(context.Background()))
}

func TestSettingService_UpdateSettings_PersistsCustomModelPricingEnabled(t *testing.T) {
	repo := &settingUpdateRepoStub{}
	svc := NewSettingService(repo, &config.Config{})
	err := svc.UpdateSettings(context.Background(), &SystemSettings{CustomModelPricingEnabled: true})
	require.NoError(t, err)
	require.Equal(t, "true", repo.updates[SettingKeyCustomModelPricingEnabled])
}

func TestGetModelPricingWithSource_CustomDisabledUsesCatalog(t *testing.T) {
	bs := newBillingWithCustomPricing(t, customDeepSeekFlashJSON, false)

	pricing, source, err := bs.GetModelPricingWithSource("deepseek-v4-flash")
	require.NoError(t, err)
	require.Equal(t, PricingSourceLiteLLM, source)
	// forceDeepSeekRates overwrites catalog with official off-peak Flash rates
	require.InDelta(t, deepseekFlashOffPeakInputPrice, pricing.InputPricePerToken, 1e-15)
	require.InDelta(t, deepseekFlashOffPeakOutputPrice, pricing.OutputPricePerToken, 1e-15)
}

func TestGetModelPricingWithSource_CustomEnabledHit(t *testing.T) {
	bs := newBillingWithCustomPricing(t, customDeepSeekFlashJSON, true)

	pricing, source, err := bs.GetModelPricingWithSource("deepseek-v4-flash")
	require.NoError(t, err)
	require.Equal(t, PricingSourceCustom, source)
	// 价卡基数为低谷价；高峰在 CalculateCostUnified 中 ×2
	require.InDelta(t, 1e-6, pricing.InputPricePerToken, 1e-15)
	require.InDelta(t, 4e-6, pricing.OutputPricePerToken, 1e-15)
	require.InDelta(t, 2e-8, pricing.CacheReadPricePerToken, 1e-15)
	require.True(t, pricing.ApplyDeepSeekPeakSchedule)
}

func TestGetModelPricingWithSource_CustomEnabledMissFallsBack(t *testing.T) {
	bs := newBillingWithCustomPricing(t, customDeepSeekFlashJSON, true)

	pricing, source, err := bs.GetModelPricingWithSource("claude-sonnet-4")
	require.NoError(t, err)
	require.Equal(t, PricingSourceLiteLLM, source)
	// hardcoded fallback for claude-sonnet-4
	require.InDelta(t, 3e-6, pricing.InputPricePerToken, 1e-15)
}

func TestResolve_CustomPricingSource(t *testing.T) {
	bs := newBillingWithCustomPricing(t, customDeepSeekFlashJSON, true)
	resolver := NewModelPricingResolver(nil, bs)

	resolved := resolver.Resolve(context.Background(), PricingInput{Model: "deepseek-v4-flash"})
	require.NotNil(t, resolved)
	require.Equal(t, PricingSourceCustom, resolved.Source)
	require.InDelta(t, 1e-6, resolved.BasePricing.InputPricePerToken, 1e-15)
	require.True(t, resolved.BasePricing.ApplyDeepSeekPeakSchedule)
}

func TestCalculateCostUnified_CustomPricingPeakOffPeak(t *testing.T) {
	bs := newBillingWithCustomPricing(t, customDeepSeekFlashJSON, true)
	resolver := NewModelPricingResolver(nil, bs)

	tokens := UsageTokens{InputTokens: 1000, OutputTokens: 500, CacheReadTokens: 1000}
	offPeakTotal := 1000*1e-6 + 500*4e-6 + 1000*2e-8

	offPeak, err := bs.CalculateCostUnified(CostInput{
		Ctx: context.Background(), Model: "deepseek-v4-flash", Tokens: tokens,
		RateMultiplier: 1.0, Resolver: resolver,
		PricingAt: time.Date(2026, 8, 24, 12, 0, 0, 0, time.UTC), // weekday off-peak
	})
	require.NoError(t, err)
	require.InDelta(t, offPeakTotal, offPeak.TotalCost, 1e-10)

	peak, err := bs.CalculateCostUnified(CostInput{
		Ctx: context.Background(), Model: "deepseek-v4-flash", Tokens: tokens,
		RateMultiplier: 1.0, Resolver: resolver,
		PricingAt: time.Date(2026, 8, 24, 2, 0, 0, 0, time.UTC), // weekday peak
	})
	require.NoError(t, err)
	require.InDelta(t, offPeakTotal*2, peak.TotalCost, 1e-10)
}

func TestResolve_GroupPricingStillBeatsCustom(t *testing.T) {
	bs := newBillingWithCustomPricing(t, customDeepSeekFlashJSON, true)
	resolver := NewModelPricingResolver(nil, bs)

	inputPrice := 1e-6
	outputPrice := 3e-6
	group := &Group{
		ID: 1, Name: "ds-group", Platform: PlatformDeepseek, Status: StatusActive,
		ModelPricing: []ChannelModelPricing{{
			Models: []string{"deepseek-v4-flash"}, BillingMode: BillingModeToken,
			InputPrice: &inputPrice, OutputPrice: &outputPrice,
		}},
	}

	resolved := resolver.Resolve(context.Background(), PricingInput{
		Model: "deepseek-v4-flash", Group: group,
	})
	require.Equal(t, PricingSourceGroup, resolved.Source)
	require.InDelta(t, 1e-6, resolved.BasePricing.InputPricePerToken, 1e-15)
	require.InDelta(t, 3e-6, resolved.BasePricing.OutputPricePerToken, 1e-15)
}

func TestPricingService_LoadAndLookupCustomModelPricing(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "custom.json")
	require.NoError(t, os.WriteFile(path, []byte(customDeepSeekFlashJSON), 0o644))

	svc := &PricingService{
		cfg:                    &config.Config{},
		customModelPricingData: make(map[string]*LiteLLMModelPricing),
	}
	svc.cfg.Pricing.CustomFile = path
	require.NoError(t, svc.loadCustomModelPricingFile())

	hit := svc.GetIdentifiedCustomModelPricing("deepseek-v4-flash")
	require.NotNil(t, hit)
	require.InDelta(t, 2e-6, hit.InputCostPerToken, 1e-15)

	miss := svc.GetIdentifiedCustomModelPricing("gpt-4o")
	require.Nil(t, miss)

	// hot reload on change
	require.NoError(t, os.WriteFile(path, []byte(`{
		"deepseek-v4-flash": {
			"litellm_provider": "deepseek",
			"mode": "chat",
			"input_cost_per_token": 9e-06,
			"output_cost_per_token": 9e-06
		}
	}`), 0o644))
	svc.reloadIfCustomModelPricingFileChanged()
	hit = svc.GetIdentifiedCustomModelPricing("deepseek-v4-flash")
	require.NotNil(t, hit)
	require.InDelta(t, 9e-6, hit.InputCostPerToken, 1e-15)
}
