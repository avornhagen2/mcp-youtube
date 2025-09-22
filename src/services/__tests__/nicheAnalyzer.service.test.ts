import { NicheAnalyzerService } from "../nicheAnalyzer.service";
import { CacheService } from "../cache.service";
import { VideoManagement } from "../../functions/videos";
import { executeInitialCandidateSearch } from "../analysis/phase1-candidate-search";
import { executeChannelPreFiltering } from "../analysis/phase2-channel-filtering";
import { executeDeepConsistencyAnalysis } from "../analysis/phase3-deep-analysis";
import { formatAndRankAnalysisResults } from "../analysis/phase4-ranking-formatting";
import {
  FindConsistentOutlierChannelsOptions,
  NicheAnalysisOutput,
} from "../../types/analyzer.types";
import { ChannelCache } from "../analysis/analysis.types";

// Mock all the dependencies
jest.mock("../cache.service");
jest.mock("../../functions/videos");
jest.mock("../analysis/phase1-candidate-search");
jest.mock("../analysis/phase2-channel-filtering");
jest.mock("../analysis/phase3-deep-analysis");
jest.mock("../analysis/phase4-ranking-formatting");

describe("NicheAnalyzerService", () => {
  let nicheAnalyzerService: NicheAnalyzerService;
  let mockCacheService: jest.Mocked<CacheService>;
  let mockVideoManagement: jest.Mocked<VideoManagement>;

  // Mock phase functions
  const mockExecuteInitialCandidateSearch =
    executeInitialCandidateSearch as jest.MockedFunction<
      typeof executeInitialCandidateSearch
    >;
  const mockExecuteChannelPreFiltering =
    executeChannelPreFiltering as jest.MockedFunction<
      typeof executeChannelPreFiltering
    >;
  const mockExecuteDeepConsistencyAnalysis =
    executeDeepConsistencyAnalysis as jest.MockedFunction<
      typeof executeDeepConsistencyAnalysis
    >;
  const mockFormatAndRankAnalysisResults =
    formatAndRankAnalysisResults as jest.MockedFunction<
      typeof formatAndRankAnalysisResults
    >;

  const defaultOptions: FindConsistentOutlierChannelsOptions = {
    query: "test query",
    channelAge: "NEW",
    consistencyLevel: "HIGH",
    outlierMagnitude: "STRONG",
    maxResults: 10,
    regionCode: "US",
    videoCategoryId: "10",
  };

  beforeEach(() => {
    // Clear all mocks
    jest.clearAllMocks();

    // Create mock instances
    mockCacheService = new CacheService() as jest.Mocked<CacheService>;
    mockVideoManagement = new VideoManagement() as jest.Mocked<VideoManagement>;

    // Setup VideoManagement mocks
    mockVideoManagement.resetApiCreditsUsed = jest.fn();
    mockVideoManagement.getApiCreditsUsed = jest.fn().mockReturnValue(100);

    // Create service instance
    nicheAnalyzerService = new NicheAnalyzerService(
      mockCacheService,
      mockVideoManagement
    );
  });

  describe("findConsistentOutlierChannels", () => {
    describe("Use Case 1: Successful end-to-end analysis run", () => {
      it("should execute all phases in correct order and pass output between phases", async () => {
        // Arrange
        const candidateChannelIds = ["channel1", "channel2", "channel3"];
        const prospects = ["channel1", "channel3"]; // After filtering
        const analysisResults: ChannelCache[] = [
          {
            _id: "channel1",
            channelTitle: "Test Channel 1",
            createdAt: new Date(),
            status: "analyzed_high_consistency",
            channelAgeDays: 100,
            subscriberCount: 1000,
            videoCount: 50,
            consistencyPercentage: 85,
            outlierVideoCount: 5,
          },
          {
            _id: "channel3",
            channelTitle: "Test Channel 3",
            createdAt: new Date(),
            status: "analyzed_high_consistency",
            channelAgeDays: 200,
            subscriberCount: 2000,
            videoCount: 75,
            consistencyPercentage: 90,
            outlierVideoCount: 8,
          },
        ];
        const finalOutput: NicheAnalysisOutput = {
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0, // Will be updated
            candidatesAnalyzed: 0, // Will be updated
            apiCreditsUsed: 0, // Will be updated
          },
          results: [
            {
              channelId: "channel1",
              channelTitle: "Test Channel 1",
              channelAgeDays: 100,
              subscriberCount: 1000,
              videoCount: 50,
              analysis: {
                consistencyPercentage: 85,
                outlierVideoCount: 5,
              },
            },
          ],
        };

        // Setup mocks
        mockExecuteInitialCandidateSearch.mockResolvedValue(
          candidateChannelIds
        );
        mockExecuteChannelPreFiltering.mockResolvedValue(prospects);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: analysisResults,
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue(finalOutput);

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert - Verify execution order
        expect(mockVideoManagement.resetApiCreditsUsed).toHaveBeenCalledTimes(
          1
        );

        // Verify execution order by checking the call order
        const resetCallOrder =
          mockVideoManagement.resetApiCreditsUsed.mock.invocationCallOrder[0];
        const phase1CallOrder =
          mockExecuteInitialCandidateSearch.mock.invocationCallOrder[0];
        const phase2CallOrder =
          mockExecuteChannelPreFiltering.mock.invocationCallOrder[0];
        const phase3CallOrder =
          mockExecuteDeepConsistencyAnalysis.mock.invocationCallOrder[0];
        const phase4CallOrder =
          mockFormatAndRankAnalysisResults.mock.invocationCallOrder[0];

        expect(resetCallOrder).toBeLessThan(phase1CallOrder);
        expect(phase1CallOrder).toBeLessThan(phase2CallOrder);
        expect(phase2CallOrder).toBeLessThan(phase3CallOrder);
        expect(phase3CallOrder).toBeLessThan(phase4CallOrder);

        // Verify Phase 1 was called first with correct parameters
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledTimes(1);
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledWith(
          defaultOptions,
          mockCacheService,
          mockVideoManagement
        );

        // Verify Phase 2 was called with output from Phase 1
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledTimes(1);
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledWith(
          candidateChannelIds, // Output from Phase 1
          defaultOptions,
          mockCacheService,
          mockVideoManagement
        );

        // Verify Phase 3 was called with output from Phase 2
        expect(mockExecuteDeepConsistencyAnalysis).toHaveBeenCalledTimes(1);
        expect(mockExecuteDeepConsistencyAnalysis).toHaveBeenCalledWith(
          prospects, // Output from Phase 2
          defaultOptions,
          mockCacheService,
          mockVideoManagement
        );

        // Verify Phase 4 was called with output from Phase 3
        expect(mockFormatAndRankAnalysisResults).toHaveBeenCalledTimes(1);
        expect(mockFormatAndRankAnalysisResults).toHaveBeenCalledWith(
          analysisResults, // Output from Phase 3
          defaultOptions,
          false // quotaExceeded from Phase 3
        );

        // Verify final output has correct summary values
        expect(result.summary.candidatesFound).toBe(3);
        expect(result.summary.candidatesAnalyzed).toBe(2);
        expect(result.summary.apiCreditsUsed).toBe(100);
      });
    });

    describe("Use Case 2: API credit usage tracking", () => {
      it("should correctly track and report API credits used", async () => {
        // Arrange
        const apiCreditsUsed = 250;
        mockVideoManagement.getApiCreditsUsed.mockReturnValue(apiCreditsUsed);

        mockExecuteInitialCandidateSearch.mockResolvedValue([
          "channel1",
          "channel2",
        ]);
        mockExecuteChannelPreFiltering.mockResolvedValue(["channel1"]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(mockVideoManagement.resetApiCreditsUsed).toHaveBeenCalledTimes(
          1
        );

        // Verify reset was called before phase 1
        const resetCallOrder =
          mockVideoManagement.resetApiCreditsUsed.mock.invocationCallOrder[0];
        const phase1CallOrder =
          mockExecuteInitialCandidateSearch.mock.invocationCallOrder[0];
        expect(resetCallOrder).toBeLessThan(phase1CallOrder);

        expect(mockVideoManagement.getApiCreditsUsed).toHaveBeenCalledTimes(1);
        expect(result.summary.apiCreditsUsed).toBe(apiCreditsUsed);
      });

      it("should reset API credits at the beginning of each run", async () => {
        // Arrange
        mockExecuteInitialCandidateSearch.mockResolvedValue([]);
        mockExecuteChannelPreFiltering.mockResolvedValue([]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        await nicheAnalyzerService.findConsistentOutlierChannels(
          defaultOptions
        );
        await nicheAnalyzerService.findConsistentOutlierChannels(
          defaultOptions
        );

        // Assert
        expect(mockVideoManagement.resetApiCreditsUsed).toHaveBeenCalledTimes(
          2
        );
      });
    });

    describe("Use Case 3: Error handling in middle phases", () => {
      it("should handle error in Phase 2 and throw descriptive error", async () => {
        // Arrange
        const phase2Error = new Error("Channel filtering failed");
        mockExecuteInitialCandidateSearch.mockResolvedValue(["channel1"]);
        mockExecuteChannelPreFiltering.mockRejectedValue(phase2Error);

        // Act & Assert
        await expect(
          nicheAnalyzerService.findConsistentOutlierChannels(defaultOptions)
        ).rejects.toThrow(
          "Failed to find consistent outlier channels: Channel filtering failed"
        );

        // Verify that Phase 1 was called but Phase 3 and 4 were not
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledTimes(1);
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledTimes(1);
        expect(mockExecuteDeepConsistencyAnalysis).not.toHaveBeenCalled();
        expect(mockFormatAndRankAnalysisResults).not.toHaveBeenCalled();
      });

      it("should handle error in Phase 1 and throw descriptive error", async () => {
        // Arrange
        const phase1Error = new Error("Search API failed");
        mockExecuteInitialCandidateSearch.mockRejectedValue(phase1Error);

        // Act & Assert
        await expect(
          nicheAnalyzerService.findConsistentOutlierChannels(defaultOptions)
        ).rejects.toThrow(
          "Failed to find consistent outlier channels: Search API failed"
        );

        // Verify that only Phase 1 was attempted
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledTimes(1);
        expect(mockExecuteChannelPreFiltering).not.toHaveBeenCalled();
        expect(mockExecuteDeepConsistencyAnalysis).not.toHaveBeenCalled();
        expect(mockFormatAndRankAnalysisResults).not.toHaveBeenCalled();
      });

      it("should handle error in Phase 3 and throw descriptive error", async () => {
        // Arrange
        const phase3Error = new Error("Deep analysis failed");
        mockExecuteInitialCandidateSearch.mockResolvedValue(["channel1"]);
        mockExecuteChannelPreFiltering.mockResolvedValue(["channel1"]);
        mockExecuteDeepConsistencyAnalysis.mockRejectedValue(phase3Error);

        // Act & Assert
        await expect(
          nicheAnalyzerService.findConsistentOutlierChannels(defaultOptions)
        ).rejects.toThrow(
          "Failed to find consistent outlier channels: Deep analysis failed"
        );

        // Verify that Phases 1-3 were called but Phase 4 was not
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledTimes(1);
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledTimes(1);
        expect(mockExecuteDeepConsistencyAnalysis).toHaveBeenCalledTimes(1);
        expect(mockFormatAndRankAnalysisResults).not.toHaveBeenCalled();
      });

      it("should handle error in Phase 4 and throw descriptive error", async () => {
        // Arrange
        const phase4Error = new Error("Formatting failed");
        mockExecuteInitialCandidateSearch.mockResolvedValue(["channel1"]);
        mockExecuteChannelPreFiltering.mockResolvedValue(["channel1"]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockImplementation(() => {
          throw phase4Error;
        });

        // Act & Assert
        await expect(
          nicheAnalyzerService.findConsistentOutlierChannels(defaultOptions)
        ).rejects.toThrow(
          "Failed to find consistent outlier channels: Formatting failed"
        );

        // Verify that all phases were called
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledTimes(1);
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledTimes(1);
        expect(mockExecuteDeepConsistencyAnalysis).toHaveBeenCalledTimes(1);
        expect(mockFormatAndRankAnalysisResults).toHaveBeenCalledTimes(1);
      });
    });

    describe("Additional critical test cases", () => {
      it("should handle quota exceeded scenario correctly", async () => {
        // Arrange
        const analysisResults: ChannelCache[] = [
          {
            _id: "channel1",
            channelTitle: "Test Channel",
            createdAt: new Date(),
            status: "analyzed_high_consistency",
            channelAgeDays: 100,
            subscriberCount: 1000,
            videoCount: 50,
            consistencyPercentage: 85,
            outlierVideoCount: 5,
          },
        ];

        mockExecuteInitialCandidateSearch.mockResolvedValue([
          "channel1",
          "channel2",
          "channel3",
        ]);
        mockExecuteChannelPreFiltering.mockResolvedValue([
          "channel1",
          "channel2",
        ]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: analysisResults,
          quotaExceeded: true, // Quota was exceeded
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "PARTIAL_DUE_TO_QUOTA",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
            message: "Analysis was partial due to quota limitations",
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(mockFormatAndRankAnalysisResults).toHaveBeenCalledWith(
          analysisResults,
          defaultOptions,
          true // quotaExceeded should be passed as true
        );
        expect(result.status).toBe("PARTIAL_DUE_TO_QUOTA");
      });

      it("should handle empty results from initial search", async () => {
        // Arrange
        mockExecuteInitialCandidateSearch.mockResolvedValue([]);
        mockExecuteChannelPreFiltering.mockResolvedValue([]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(result.summary.candidatesFound).toBe(0);
        expect(result.summary.candidatesAnalyzed).toBe(0);
        expect(result.results).toEqual([]);
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledWith(
          [], // Empty array should be passed
          defaultOptions,
          mockCacheService,
          mockVideoManagement
        );
      });

      it("should handle all channels filtered out in Phase 2", async () => {
        // Arrange
        mockExecuteInitialCandidateSearch.mockResolvedValue([
          "channel1",
          "channel2",
        ]);
        mockExecuteChannelPreFiltering.mockResolvedValue([]); // All filtered out
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(result.summary.candidatesFound).toBe(2);
        expect(result.summary.candidatesAnalyzed).toBe(0);
        expect(mockExecuteDeepConsistencyAnalysis).toHaveBeenCalledWith(
          [], // Empty array should be passed to Phase 3
          defaultOptions,
          mockCacheService,
          mockVideoManagement
        );
      });

      it("should preserve error context when rethrowing", async () => {
        // Arrange
        const originalError = new Error("Network timeout");
        originalError.stack = "Original stack trace";
        mockExecuteInitialCandidateSearch.mockRejectedValue(originalError);

        // Act & Assert
        try {
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );
          fail("Should have thrown an error");
        } catch (error: any) {
          expect(error.message).toBe(
            "Failed to find consistent outlier channels: Network timeout"
          );
          // The error should be a new Error instance
          expect(error).not.toBe(originalError);
        }
      });

      it("should pass correct parameters to all phases", async () => {
        // Arrange
        const customOptions: FindConsistentOutlierChannelsOptions = {
          query: "custom query",
          channelAge: "ESTABLISHED",
          consistencyLevel: "MODERATE",
          outlierMagnitude: "STANDARD",
          maxResults: 25,
          regionCode: "UK",
          videoCategoryId: "20",
        };

        mockExecuteInitialCandidateSearch.mockResolvedValue(["channel1"]);
        mockExecuteChannelPreFiltering.mockResolvedValue(["channel1"]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        await nicheAnalyzerService.findConsistentOutlierChannels(customOptions);

        // Assert - Verify all phases received the correct options
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledWith(
          customOptions,
          mockCacheService,
          mockVideoManagement
        );
        expect(mockExecuteChannelPreFiltering).toHaveBeenCalledWith(
          expect.any(Array),
          customOptions,
          mockCacheService,
          mockVideoManagement
        );
        expect(mockExecuteDeepConsistencyAnalysis).toHaveBeenCalledWith(
          expect.any(Array),
          customOptions,
          mockCacheService,
          mockVideoManagement
        );
        expect(mockFormatAndRankAnalysisResults).toHaveBeenCalledWith(
          expect.any(Array),
          customOptions,
          expect.any(Boolean)
        );
      });

      it("should handle undefined error messages gracefully", async () => {
        // Arrange
        const errorWithoutMessage = new Error();
        errorWithoutMessage.message = undefined as any;
        mockExecuteInitialCandidateSearch.mockRejectedValue(
          errorWithoutMessage
        );

        // Act & Assert
        await expect(
          nicheAnalyzerService.findConsistentOutlierChannels(defaultOptions)
        ).rejects.toThrow(
          "Failed to find consistent outlier channels: undefined"
        );
      });

      it("should correctly count analyzed candidates from Phase 3 results", async () => {
        // Arrange
        const analysisResults: ChannelCache[] = [
          {
            _id: "channel1",
            channelTitle: "Channel 1",
            createdAt: new Date(),
            status: "analyzed_high_consistency",
            channelAgeDays: 100,
            subscriberCount: 1000,
            videoCount: 50,
            consistencyPercentage: 85,
            outlierVideoCount: 5,
          },
          {
            _id: "channel2",
            channelTitle: "Channel 2",
            createdAt: new Date(),
            status: "analyzed_low_consistency",
            channelAgeDays: 150,
            subscriberCount: 1500,
            videoCount: 60,
            consistencyPercentage: 45,
            outlierVideoCount: 2,
          },
          {
            _id: "channel3",
            channelTitle: "Channel 3",
            createdAt: new Date(),
            status: "analyzed_high_consistency",
            channelAgeDays: 200,
            subscriberCount: 2000,
            videoCount: 70,
            consistencyPercentage: 92,
            outlierVideoCount: 10,
          },
        ];

        mockExecuteInitialCandidateSearch.mockResolvedValue([
          "channel1",
          "channel2",
          "channel3",
          "channel4",
          "channel5",
        ]);
        mockExecuteChannelPreFiltering.mockResolvedValue([
          "channel1",
          "channel2",
          "channel3",
        ]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: analysisResults,
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [], // Phase 4 might filter some out
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(result.summary.candidatesFound).toBe(5);
        expect(result.summary.candidatesAnalyzed).toBe(3); // Should match analysisResults.length
      });
    });

    describe("Edge cases and boundary conditions", () => {
      it("should handle very large numbers of candidates", async () => {
        // Arrange
        const largeCandidateList = Array.from(
          { length: 1000 },
          (_, i) => `channel${i}`
        );
        const largeProspectList = largeCandidateList.slice(0, 500);
        const largeAnalysisResults: ChannelCache[] = largeProspectList
          .slice(0, 100)
          .map((id) => ({
            _id: id,
            channelTitle: `Title ${id}`,
            createdAt: new Date(),
            status: "analyzed_high_consistency",
            channelAgeDays: 100,
            subscriberCount: 1000,
            videoCount: 50,
            consistencyPercentage: 85,
            outlierVideoCount: 5,
          }));

        mockExecuteInitialCandidateSearch.mockResolvedValue(largeCandidateList);
        mockExecuteChannelPreFiltering.mockResolvedValue(largeProspectList);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: largeAnalysisResults,
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(result.summary.candidatesFound).toBe(1000);
        expect(result.summary.candidatesAnalyzed).toBe(100);
      });

      it("should handle zero API credits used", async () => {
        // Arrange
        mockVideoManagement.getApiCreditsUsed.mockReturnValue(0);

        mockExecuteInitialCandidateSearch.mockResolvedValue([]);
        mockExecuteChannelPreFiltering.mockResolvedValue([]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            defaultOptions
          );

        // Assert
        expect(result.summary.apiCreditsUsed).toBe(0);
      });

      it("should handle options without optional fields", async () => {
        // Arrange
        const minimalOptions: FindConsistentOutlierChannelsOptions = {
          query: "test",
          channelAge: "NEW",
          consistencyLevel: "HIGH",
          outlierMagnitude: "STRONG",
          maxResults: 10,
          // No regionCode or videoCategoryId
        };

        mockExecuteInitialCandidateSearch.mockResolvedValue([]);
        mockExecuteChannelPreFiltering.mockResolvedValue([]);
        mockExecuteDeepConsistencyAnalysis.mockResolvedValue({
          results: [],
          quotaExceeded: false,
        });
        mockFormatAndRankAnalysisResults.mockReturnValue({
          status: "COMPLETED_SUCCESSFULLY",
          summary: {
            candidatesFound: 0,
            candidatesAnalyzed: 0,
            apiCreditsUsed: 0,
          },
          results: [],
        });

        // Act
        const result =
          await nicheAnalyzerService.findConsistentOutlierChannels(
            minimalOptions
          );

        // Assert
        expect(mockExecuteInitialCandidateSearch).toHaveBeenCalledWith(
          minimalOptions,
          mockCacheService,
          mockVideoManagement
        );
        expect(result).toBeDefined();
      });
    });
  });

  describe("Constructor", () => {
    it("should properly initialize with dependencies", () => {
      // Arrange & Act
      const service = new NicheAnalyzerService(
        mockCacheService,
        mockVideoManagement
      );

      // Assert
      expect(service).toBeDefined();
      expect(service).toBeInstanceOf(NicheAnalyzerService);
    });
  });
});
